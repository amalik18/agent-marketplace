import "dotenv/config";
import express from "express";
import cors from "cors";
import { v4 as uuid } from "uuid";
import { z } from "zod";
import Database from "better-sqlite3";
import { Coordinator } from "../agents/coordinator.js";
import { BusinessAgent } from "../agents/business-agent.js";
import { HumanEscalationAgent } from "../agents/human-escalation.js";
import { LLMRouter } from "../router/router.js";
import { InMemoryRegistry } from "../registry/registry.js";
import { SQLiteStateStore } from "../state/store.js";
import { AnthropicLLMClient, createScenarioMock } from "../llm/client.js";
import { BUSINESSES } from "../config/seed-businesses.js";
import { IntentSchema } from "../protocols/schemas.js";
import type { HandoffMessage, ContextDigest } from "../protocols/handoff.js";

const isDev = process.env.NODE_ENV !== "production";

const CreateJobBody = z.object({ input: z.string().min(1) });
const SendMessageBody = z.object({ intent: IntentSchema, data: z.unknown() });

const TERMINAL_STATES = new Set(["booked", "escalated", "failed"]);

const PORT = process.env.PORT ?? 3000;
const USE_MOCK = process.env.USE_MOCK_LLM !== "false"; // mock unless explicitly "false"

const db = new Database("marketplace.db");
db.pragma("journal_mode = WAL");

const llm = USE_MOCK ? createScenarioMock() : new AnthropicLLMClient();
const registry = new InMemoryRegistry();
const stateStore = new SQLiteStateStore(db);

const humanAgent = new HumanEscalationAgent(db);
registry.register(humanAgent);
for (const config of BUSINESSES) registry.register(new BusinessAgent(config));

const coordinator = new Coordinator(new LLMRouter(llm), registry, stateStore);

const app = express();
app.use(cors());
app.use(express.json({ limit: "16kb" }));

function buildMessage(requestId: string, input: string, digest: ContextDigest): HandoffMessage {
  return {
    id: uuid(), request_id: requestId, source: "customer", target: "coordinator",
    intent: "classify", payload: { intent: "classify", data: { raw_input: input } },
    context_digest: digest, timestamp: new Date().toISOString(), attempt: 1,
  };
}

app.post("/jobs", async (req, res) => {
  const parsed = CreateJobBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Invalid request body", issues: parsed.error.issues }); return; }

  const input = parsed.data.input.trim();
  if (!input) { res.status(400).json({ error: "Missing or empty 'input' field" }); return; }

  const requestId = uuid();
  const digest: ContextDigest = {
    original_request: input, classification: null,
    agents_contacted: [], decline_reasons: [], current_state: "intake",
  };

  try {
    const response = await coordinator.handle(buildMessage(requestId, input, digest));
    res.status(201).json({ job_id: requestId, response, customer_update: coordinator.getCustomerUpdate(requestId) });
  } catch (err) {
    console.error("[API] POST /jobs error:", err);
    res.status(500).json({ error: "Internal server error", ...(isDev && { detail: (err as Error).message }) });
  }
});

app.post("/jobs/:id/messages", async (req, res) => {
  const { id: jobId } = req.params;
  const job = stateStore.getJob(jobId);
  if (!job) { res.status(404).json({ error: "Job not found" }); return; }

  if (TERMINAL_STATES.has(job.context_digest.current_state)) {
    res.status(409).json({ error: `Job is in terminal state '${job.context_digest.current_state}'` }); return;
  }

  const parsed = SendMessageBody.safeParse(req.body);
  if (!parsed.success) { res.status(400).json({ error: "Invalid request body", issues: parsed.error.issues }); return; }

  const { intent, data } = parsed.data;

  const message: HandoffMessage = {
    id: uuid(), request_id: jobId, source: "customer", target: "coordinator",
    intent,
    payload: { intent: intent as "classify", data: data as { raw_input: string } },
    context_digest: job.context_digest, timestamp: new Date().toISOString(), attempt: 1,
  };

  try {
    const response = await coordinator.handle(message);
    res.json({ job_id: jobId, response, customer_update: coordinator.getCustomerUpdate(jobId) });
  } catch (err) {
    console.error(`[API] POST /jobs/${jobId}/messages error:`, err);
    res.status(500).json({ error: "Internal server error", ...(isDev && { detail: (err as Error).message }) });
  }
});

app.get("/jobs/:id", (req, res) => {
  const update = coordinator.getCustomerUpdate(req.params.id);
  if (!update) { res.status(404).json({ error: "Job not found" }); return; }
  res.json(update);
});

app.get("/jobs/:id/transcript", (req, res) => {
  const job = stateStore.getJob(req.params.id);
  if (!job) { res.status(404).json({ error: "Job not found" }); return; }
  res.json({
    job_id: job.job_id, current_state: job.current_state,
    context_digest: job.context_digest, transitions: job.transitions,
    created_at: job.created_at, updated_at: job.updated_at,
  });
});

app.get("/api/escalations", (_req, res) => {
  const tickets = humanAgent.getQueue().map(t => ({
    ...t,
    context_digest: JSON.parse(t.context_digest),
  }));
  res.json(tickets);
});

app.get("/api/escalations/:ticketId", (req, res) => {
  const ticket = humanAgent.getTicket(req.params.ticketId);
  if (!ticket) { res.status(404).json({ error: "Ticket not found" }); return; }
  res.json({
    ...ticket,
    context_digest: JSON.parse(ticket.context_digest),
    customer_contact: ticket.customer_contact ? JSON.parse(ticket.customer_contact) : null,
  });
});

app.post("/api/escalations/:ticketId/resolve", (req, res) => {
  const { resolution } = req.body as { resolution?: string };
  const status = resolution || "resolved";
  const updated = humanAgent.resolveTicket(req.params.ticketId, status);
  if (!updated) { res.status(404).json({ error: "Ticket not found or already resolved" }); return; }
  res.json({ ticket_id: req.params.ticketId, status });
});

app.get("/api/bookings", (_req, res) => {
  const jobs = stateStore.getJobsByState("booked");
  res.json(jobs.map(j => {
    const bookTransition = j.transitions.find(t => t.to === "booked");
    const classifyTransition = j.transitions.find(t => t.to === "routing");
    return {
      job_id: j.job_id,
      original_request: j.context_digest.original_request,
      category: j.context_digest.classification?.category ?? "unknown",
      urgency: j.context_digest.classification?.urgency ?? "routine",
      agent: j.context_digest.agents_contacted.at(-1) ?? "unknown",
      booked_at: bookTransition?.timestamp ?? j.updated_at,
      classified_at: classifyTransition?.timestamp ?? j.created_at,
      transitions: j.transitions,
    };
  }));
});

// Isolated demo runner — always uses mock LLM with scenario-specific business configs
app.post("/api/demo/:scenario", async (req, res) => {
  const { scenario } = req.params;

  const SCENARIO_FLOWS: Record<string, { inputs: string[]; businessOverrides?: Partial<import("../config/seed-businesses.js").BusinessConfig>[] }> = {
    "happy-path": {
      inputs: ["My kitchen sink is leaking and water is pooling under the cabinet"],
    },
    "wrong-category": {
      inputs: ["My lights keep flickering when the AC turns on"],
    },
    "no-availability": {
      inputs: ["I need a plumber tomorrow morning"],
      businessOverrides: [{ id: "plumber-joe", slots: [] }],
    },
    "escalation": {
      inputs: ["I have water damage in my ceiling, mold smell, and the drywall is sagging"],
    },
    "ambiguous": {
      inputs: ["There's a weird smell near my water heater", "sulfur"],
    },
  };

  const flow = SCENARIO_FLOWS[scenario];
  if (!flow) { res.status(404).json({ error: `Unknown scenario: ${scenario}` }); return; }

  // Build an isolated coordinator with mock LLM
  const demoDb = new Database(":memory:");
  const mockLlm = createScenarioMock();
  const demoRegistry = new InMemoryRegistry();
  const demoStore = new SQLiteStateStore(demoDb);
  const demoHuman = new HumanEscalationAgent(demoDb);
  demoRegistry.register(demoHuman);

  const configs = BUSINESSES.map(b => {
    const override = flow.businessOverrides?.find(o => o.id === b.id);
    return override ? { ...b, ...override } : b;
  });
  for (const c of configs) demoRegistry.register(new BusinessAgent(c));

  const demoCoordinator = new Coordinator(new LLMRouter(mockLlm), demoRegistry, demoStore);

  try {
    const requestId = uuid();
    const steps: Array<{ input: string; response: unknown; state: string }> = [];

    for (const input of flow.inputs) {
      const digest: ContextDigest = demoStore.getJob(requestId)?.context_digest ?? {
        original_request: input, classification: null,
        agents_contacted: [], decline_reasons: [], current_state: "intake",
      };

      const message: HandoffMessage = {
        id: uuid(), request_id: requestId, source: "customer", target: "coordinator",
        intent: "classify", payload: { intent: "classify", data: { raw_input: input } },
        context_digest: digest, timestamp: new Date().toISOString(), attempt: 1,
      };

      const response = await demoCoordinator.handle(message);
      const job = demoStore.getJob(requestId)!;

      steps.push({ input, response, state: job.current_state });

      // Auto-book if presenting options
      if (job.current_state === "presenting_options" && "available" in (response.payload as Record<string, unknown>)) {
        const slots = (response.payload as { slots?: Array<{ start: string; end: string; technician?: string }> }).slots;
        if (slots && slots.length > 0) {
          const bookMsg: HandoffMessage = {
            id: uuid(), request_id: requestId, source: "customer", target: "coordinator",
            intent: "book",
            payload: { intent: "book", data: { selected_slot: slots[0]!, customer_contact: { name: "Demo User", phone: "555-0000" }, problem_summary: input } },
            context_digest: job.context_digest, timestamp: new Date().toISOString(), attempt: 1,
          };
          const bookResp = await demoCoordinator.handle(bookMsg);
          const bookedJob = demoStore.getJob(requestId)!;
          steps.push({ input: `[auto-book] ${slots[0]!.start}`, response: bookResp, state: bookedJob.current_state });
        }
      }
    }

    const finalJob = demoStore.getJob(requestId)!;
    // Persist the demo job to the main DB so it shows up in operator panel
    const mainRequestId = uuid();
    stateStore.createJob(mainRequestId, finalJob.context_digest);
    for (const t of finalJob.transitions) {
      try { stateStore.transition(mainRequestId, t.to, t.trigger, t.agent, t.detail); } catch { /* terminal state re-transition may fail */ }
    }

    res.json({
      scenario,
      job_id: mainRequestId,
      steps,
      final_state: finalJob.current_state,
      transitions: finalJob.transitions,
      customer_update: demoCoordinator.getCustomerUpdate(requestId),
    });
  } catch (err) {
    console.error(`[API] Demo ${scenario} error:`, err);
    res.status(500).json({ error: "Demo scenario failed", ...(isDev && { detail: (err as Error).message }) });
  }
});

app.get("/api/info", (_req, res) => {
  res.json({
    mode: USE_MOCK ? "mock" : "live",
    businesses: BUSINESSES.map(b => ({ id: b.id, name: b.name, categories: b.categories })),
  });
});

if (process.env.NODE_ENV !== "test") {
  app.listen(PORT, () => {
    console.log(`Agent Marketplace API running on http://localhost:${PORT}`);
    console.log(`LLM mode: ${USE_MOCK ? "mock" : "live"}`);
  });
}

export { app, coordinator, stateStore };
