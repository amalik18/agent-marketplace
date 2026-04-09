import { describe, it, expect, beforeEach } from "vitest";
import { v4 as uuid } from "uuid";
import Database from "better-sqlite3";
import { Coordinator } from "../src/agents/coordinator.js";
import { BusinessAgent } from "../src/agents/business-agent.js";
import { HumanEscalationAgent } from "../src/agents/human-escalation.js";
import { LLMRouter } from "../src/router/router.js";
import { InMemoryRegistry } from "../src/registry/registry.js";
import { SQLiteStateStore } from "../src/state/store.js";
import { createScenarioMock } from "../src/llm/client.js";
import type { HandoffMessage } from "../src/protocols/handoff.js";
import {
  TOMORROW_9AM, TOMORROW_11AM,
  coordinatorPlumberConfig, coordinatorElectricianConfig, coordinatorHvacConfig,
  makeDigest, makeClassifyMsg,
} from "./fixtures.js";

describe("Coordinator — end-to-end with mock LLM", () => {
  let coordinator: Coordinator;
  let stateStore: SQLiteStateStore;
  let db: Database.Database;

  beforeEach(() => {
    db = new Database(":memory:");
    const mock = createScenarioMock();
    const router = new LLMRouter(mock);
    const registry = new InMemoryRegistry();
    stateStore = new SQLiteStateStore(db);

    registry.register(new HumanEscalationAgent(db));
    registry.register(new BusinessAgent(coordinatorPlumberConfig));
    registry.register(new BusinessAgent(coordinatorElectricianConfig));
    registry.register(new BusinessAgent(coordinatorHvacConfig));

    coordinator = new Coordinator(router, registry, stateStore);
  });

  it("Scenario 1: happy path — plumbing leak → booked", async () => {
    const msg = makeClassifyMsg("My kitchen sink is leaking and water is pooling under the cabinet");
    const resp = await coordinator.handle(msg);

    expect(resp.status).toBe("success");
    // Should have availability with slots
    expect("available" in resp.payload && resp.payload.available).toBe(true);

    const job = stateStore.getJob(msg.request_id)!;
    expect(job.current_state).toBe("presenting_options");

    // Now book
    const bookMsg: HandoffMessage = {
      id: uuid(),
      request_id: msg.request_id,
      source: "customer",
      target: "coordinator",
      intent: "book",
      payload: {
        intent: "book",
        data: {
          selected_slot: { start: TOMORROW_9AM, end: TOMORROW_11AM, technician: "Joe Smith" },
          customer_contact: { name: "Jane Doe", phone: "555-1234" },
          problem_summary: "Kitchen sink leak",
        },
      },
      context_digest: job.context_digest,
      timestamp: new Date().toISOString(),
      attempt: 1,
    };

    const bookResp = await coordinator.handle(bookMsg);
    expect(bookResp.status).toBe("success");
    expect("confirmation_id" in bookResp.payload).toBe(true);

    const finalJob = stateStore.getJob(msg.request_id)!;
    expect(finalJob.current_state).toBe("booked");
    expect(finalJob.transitions.length).toBeGreaterThanOrEqual(4);
  });

  it("Scenario 2: wrong category → reclassify → HVAC → booked", async () => {
    const msg = makeClassifyMsg("My lights keep flickering when the AC turns on");
    const resp = await coordinator.handle(msg);

    // After reclassification, should get HVAC availability
    expect(resp.status).toBe("success");
    expect("available" in resp.payload && resp.payload.available).toBe(true);

    const job = stateStore.getJob(msg.request_id)!;
    expect(job.current_state).toBe("presenting_options");
    // Should have transition through reclassifying
    const states = job.transitions.map((t) => t.to);
    expect(states).toContain("reclassifying");
  });

  it("Scenario 3: no availability → escalation", async () => {
    // Use a plumber with no available slots
    const emptyDb = new Database(":memory:");
    const mock = createScenarioMock();
    const router = new LLMRouter(mock);
    const registry = new InMemoryRegistry();
    const store = new SQLiteStateStore(emptyDb);

    const noSlotsPlumber = {
      ...coordinatorPlumberConfig,
      slots: [], // No slots
    };

    registry.register(new HumanEscalationAgent(emptyDb));
    registry.register(new BusinessAgent(noSlotsPlumber));

    const coord = new Coordinator(router, registry, store);
    const msg = makeClassifyMsg("I need a plumber tomorrow morning");
    const resp = await coord.handle(msg);

    // Should be escalated since no availability and no fallback
    expect(resp.status).toBe("success");
    expect("ticket_id" in resp.payload).toBe(true);

    const job = store.getJob(msg.request_id)!;
    expect(job.current_state).toBe("escalated");
  });

  it("Scenario 4: multi-trade emergency → direct escalation", async () => {
    const msg = makeClassifyMsg("I have water damage in my ceiling, mold smell, and the drywall is sagging");
    const resp = await coordinator.handle(msg);

    expect(resp.status).toBe("success");
    expect("ticket_id" in resp.payload).toBe(true);

    const job = stateStore.getJob(msg.request_id)!;
    expect(job.current_state).toBe("escalated");
  });

  it("Scenario 5: ambiguous → clarification → reclassify → booked", async () => {
    const msg = makeClassifyMsg("There's a weird smell near my water heater");
    const resp = await coordinator.handle(msg);

    // Should ask for clarification
    const job = stateStore.getJob(msg.request_id)!;
    expect(job.current_state).toBe("confirming_classification");

    // Customer clarifies
    const clarifyMsg: HandoffMessage = {
      id: uuid(),
      request_id: msg.request_id,
      source: "customer",
      target: "coordinator",
      intent: "classify",
      payload: { intent: "classify", data: { raw_input: "sulfur" } },
      context_digest: job.context_digest,
      timestamp: new Date().toISOString(),
      attempt: 1,
    };

    const clarifyResp = await coordinator.handle(clarifyMsg);
    expect(clarifyResp.status).toBe("success");
    expect("available" in clarifyResp.payload && clarifyResp.payload.available).toBe(true);

    const updatedJob = stateStore.getJob(msg.request_id)!;
    expect(updatedJob.current_state).toBe("presenting_options");
  });

  it("getCustomerUpdate returns correct status", () => {
    const jobId = uuid();
    stateStore.createJob(jobId, makeDigest({ original_request: "test" }));
    stateStore.transition(jobId, "classifying", "classify", "coordinator");

    const update = coordinator.getCustomerUpdate(jobId);
    expect(update?.status).toBe("understanding_problem");
  });

  it("getCustomerUpdate returns null for unknown job", () => {
    expect(coordinator.getCustomerUpdate("nonexistent")).toBeNull();
  });
});
