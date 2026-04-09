import { v4 as uuid } from "uuid";
import type {
  HandoffMessage, HandoffResponse, ContextDigest, ClassifyResponse,
  AvailabilityResponse, BookingResponse, AgentIdentifier,
} from "../protocols/handoff.js";
import { validateHandoffMessage } from "../protocols/schemas.js";
import type { Agent, Capability, HealthStatus } from "./agent.js";
import type { Router } from "../router/router.js";
import { buildReclassifyInput } from "../router/classification-prompt.js";
import type { AgentRegistry } from "../registry/registry.js";
import type { SQLiteStateStore } from "../state/store.js";
import type { State } from "../state/transitions.js";
import { shouldEscalate } from "../state/transitions.js";

export interface CustomerUpdate {
  job_id: string;
  status: "understanding_problem" | "finding_service_provider" | "checking_availability"
        | "ready_to_book" | "booked" | "connecting_with_specialist";
  message: string;
  action_required?: "confirm_classification" | "select_slot" | "provide_contact";
  data?: unknown;
}

export class Coordinator implements Agent {
  readonly id = "coordinator";
  readonly capabilities: Capability[] = [
    { intent: "classify", categories: ["plumbing", "electrical", "hvac", "general_maintenance", "unknown"] },
    { intent: "status", categories: ["plumbing", "electrical", "hvac", "general_maintenance", "unknown"] },
  ];

  constructor(
    private router: Router,
    private registry: AgentRegistry,
    private stateStore: SQLiteStateStore,
  ) {}

  async handle(message: HandoffMessage): Promise<HandoffResponse> {
    validateHandoffMessage(message);
    const start = Date.now();

    const job = this.stateStore.getJob(message.request_id)
      ?? this.stateStore.createJob(message.request_id, message.context_digest);

    console.log(`[Coordinator] Handling ${message.intent} for job ${job.job_id} (state: ${job.current_state})`);

    try {
      const result = await this.dispatch(job.job_id, job.current_state as State, message);
      const elapsed = Date.now() - start;
      console.log(`[Coordinator] Done in ${elapsed}ms → state: ${this.stateStore.getJob(job.job_id)?.current_state}, status: ${result.status}`);
      return { ...result, metadata: { ...result.metadata, processing_time_ms: elapsed } };
    } catch (err) {
      const elapsed = Date.now() - start;
      console.error(`[Coordinator] Error after ${elapsed}ms:`, (err as Error).message);
      return this.error(message.request_id, "internal_error", (err as Error).message, elapsed);
    }
  }

  // Route message to the right handler based on current job state
  private async dispatch(jobId: string, state: State, message: HandoffMessage): Promise<HandoffResponse> {
    if (state === "intake") return this.onIntake(jobId, message);
    if (state === "confirming_classification") return this.onClarification(jobId, message);
    if (state === "presenting_options") return this.onSlotSelection(jobId, message);
    return this.error(message.request_id, "invalid_state", `Cannot process in state: ${state}`);
  }

  private async onIntake(jobId: string, message: HandoffMessage): Promise<HandoffResponse> {
    const rawInput = message.payload.intent === "classify"
      ? message.payload.data.raw_input
      : message.context_digest.original_request;

    this.stateStore.transition(jobId, "classifying", "classify", this.id, "Starting classification");

    const digest = this.stateStore.getJob(jobId)!.context_digest;
    const classification = await this.router.classify(rawInput, digest);

    const updated = { ...digest, original_request: rawInput, classification, current_state: "classifying" };
    this.stateStore.updateDigest(jobId, updated);

    return this.routeClassification(jobId, classification, updated, message.request_id);
  }

  private async onClarification(jobId: string, message: HandoffMessage): Promise<HandoffResponse> {
    const digest = this.stateStore.getJob(jobId)!.context_digest;
    const input = message.payload.intent === "classify" ? message.payload.data.raw_input : "";

    this.stateStore.transition(jobId, "classifying", "classify", this.id, "Re-classifying after clarification");
    const classification = await this.router.classify(input, digest);

    const updated = { ...digest, classification, current_state: "classifying" };
    this.stateStore.updateDigest(jobId, updated);

    return this.routeClassification(jobId, classification, updated, message.request_id);
  }

  private async routeClassification(
    jobId: string, classification: ClassifyResponse, digest: ContextDigest, requestId: string,
  ): Promise<HandoffResponse> {
    const decision = await this.router.route(classification, this.registry, digest);

    if (decision.needs_clarification) {
      this.stateStore.transition(jobId, "confirming_classification", "classify", this.id,
        `Ambiguous: ${decision.clarification_question}`);
      return {
        request_id: requestId, source: this.id, status: "success",
        payload: { category: classification.category, confidence: classification.confidence, urgency: classification.urgency, ambiguity_flag: true },
        metadata: { processing_time_ms: 0 },
      };
    }

    if (decision.escalate) {
      return this.escalate(jobId, requestId, decision.escalation_reason ?? "low_confidence", digest);
    }

    this.stateStore.transition(jobId, "routing", "classify", this.id, `Classified as ${classification.category}`);
    return this.checkAvailability(jobId, requestId, decision.agents[0]!.agent.id, classification, digest);
  }

  private async checkAvailability(
    jobId: string, requestId: string, agentId: AgentIdentifier,
    classification: ClassifyResponse, digest: ContextDigest,
  ): Promise<HandoffResponse> {
    this.stateStore.transition(jobId, "awaiting_availability", "check_availability", this.id,
      `Checking availability with ${agentId}`);

    const msg = this.buildMessage(requestId, agentId, "check_availability", {
      intent: "check_availability",
      data: { category: classification.category, problem_summary: digest.original_request, urgency: classification.urgency },
    }, { ...digest, agents_contacted: [...digest.agents_contacted, agentId], current_state: "awaiting_availability" });

    const agent = this.registry.findAgents({ intent: "check_availability", category: classification.category })
      .find(r => r.agent.id === agentId);
    if (!agent) return this.escalate(jobId, requestId, "no_available_agents", digest);

    const response = await agent.agent.handle(msg);

    if (response.status === "declined") {
      const { reason, detail } = response.payload as { reason: string; detail?: string };
      const updated: ContextDigest = {
        ...digest,
        agents_contacted: [...digest.agents_contacted, agentId],
        decline_reasons: [...digest.decline_reasons, { agent_id: agentId, reason: reason as "not_my_category", detail }],
        current_state: "awaiting_availability",
      };
      this.stateStore.updateDigest(jobId, updated);
      return this.reclassify(jobId, requestId, updated);
    }

    if (response.status === "unavailable") {
      const fallbacks = this.registry.findAgents({ intent: "check_availability", category: classification.category })
        .filter(r => r.agent.id !== agentId && r.agent.id !== "human-escalation");
      if (fallbacks.length === 0) {
        return this.escalate(jobId, requestId, "no_available_agents", { ...digest, agents_contacted: [...digest.agents_contacted, agentId] });
      }
      return this.checkAvailability(jobId, requestId, fallbacks[0]!.agent.id, classification,
        { ...digest, agents_contacted: [...digest.agents_contacted, agentId] });
    }

    // Got availability — present to customer
    this.stateStore.transition(jobId, "presenting_options", "check_availability", agentId, "Availability received");
    const updated = { ...digest, agents_contacted: [...digest.agents_contacted, agentId], current_state: "presenting_options" };
    this.stateStore.updateDigest(jobId, updated);

    return { request_id: requestId, source: this.id, status: "success", payload: response.payload as AvailabilityResponse, metadata: { processing_time_ms: 0 } };
  }

  private async reclassify(jobId: string, requestId: string, digest: ContextDigest): Promise<HandoffResponse> {
    const declineCount = digest.decline_reasons.filter(d => d.reason === "not_my_category").length;
    const check = shouldEscalate(declineCount, 0);
    if (check.escalate) {
      return this.escalate(jobId, requestId, "max_retries", digest);
    }

    this.stateStore.transition(jobId, "reclassifying", "decline", this.id, "Reclassifying after decline");

    const reclassifyInput = buildReclassifyInput(digest.original_request, digest.decline_reasons);
    const classification = await this.router.classify(reclassifyInput, digest);
    const updated = { ...digest, classification, current_state: "reclassifying" };
    this.stateStore.updateDigest(jobId, updated);

    this.stateStore.transition(jobId, "routing", "classify", this.id, `Reclassified as ${classification.category}`);
    const decision = await this.router.route(classification, this.registry, updated);

    if (decision.escalate || decision.agents.length === 0) {
      return this.escalate(jobId, requestId, decision.escalation_reason ?? "no_available_agents", updated);
    }

    return this.checkAvailability(jobId, requestId, decision.agents[0]!.agent.id, classification, updated);
  }

  private async escalate(jobId: string, requestId: string, reason: string, digest: ContextDigest): Promise<HandoffResponse> {
    this.stateStore.transition(jobId, "escalating", "escalate", this.id, `Escalating: ${reason}`);

    const agents = this.registry.findAgents({ intent: "escalate", category: digest.classification?.category ?? "unknown" });
    const human = agents.find(a => a.agent.id === "human-escalation");

    if (!human) {
      this.stateStore.transition(jobId, "failed", "escalate", this.id, "No escalation agent available");
      return this.error(requestId, "no_escalation_agent", "System misconfiguration: no human escalation agent");
    }

    const reasonMap: Record<string, string> = {
      low_confidence: "low_confidence", multi_trade: "multi_trade",
      no_available_agents: "no_available_agents", max_retries: "max_retries", max_reclassifications: "max_retries",
    };

    const msg = this.buildMessage(requestId, "human-escalation", "escalate", {
      intent: "escalate",
      data: { reason: (reasonMap[reason] ?? "no_available_agents") as "low_confidence", full_digest: digest },
    }, { ...digest, current_state: "escalating" });

    const response = await human.agent.handle(msg);
    this.stateStore.transition(jobId, "escalated", "escalate", "human-escalation", "Escalation complete");

    return { request_id: requestId, source: this.id, status: "success", payload: response.payload, metadata: { processing_time_ms: 0 } };
  }

  private async onSlotSelection(jobId: string, message: HandoffMessage): Promise<HandoffResponse> {
    if (message.payload.intent !== "book") {
      return this.error(message.request_id, "expected_booking", "Expected a booking intent in presenting_options state");
    }

    const { context_digest: digest } = this.stateStore.getJob(jobId)!;
    const lastAgent = digest.agents_contacted.at(-1);
    if (!lastAgent) return this.error(message.request_id, "no_agent", "No business agent in context");

    this.stateStore.transition(jobId, "booking", "book", this.id, "Booking slot");

    const bookMsg = this.buildMessage(message.request_id, lastAgent, "book", message.payload,
      { ...digest, current_state: "booking" });

    const agent = this.registry.findAgents({ intent: "book", category: digest.classification?.category ?? "unknown" })
      .find(r => r.agent.id === lastAgent);
    if (!agent) return this.escalate(jobId, message.request_id, "no_available_agents", digest);

    const response = await agent.agent.handle(bookMsg);

    if (response.status !== "success") {
      this.stateStore.transition(jobId, "escalating", "book", this.id, "Booking failed");
      return this.escalate(jobId, message.request_id, "no_available_agents", digest);
    }

    this.stateStore.transition(jobId, "booked", "book", lastAgent, "Booking confirmed");
    this.stateStore.updateDigest(jobId, { ...digest, current_state: "booked" });
    return { request_id: message.request_id, source: this.id, status: "success", payload: response.payload as BookingResponse, metadata: { processing_time_ms: 0 } };
  }

  getCustomerUpdate(jobId: string): CustomerUpdate | null {
    const job = this.stateStore.getJob(jobId);
    if (!job) return null;
    return { job_id: jobId, ...stateToCustomerStatus(job.current_state as State) };
  }

  async healthCheck(): Promise<HealthStatus> { return "healthy"; }

  private buildMessage(
    requestId: string, target: string, intent: HandoffMessage["intent"],
    payload: HandoffMessage["payload"], digest: ContextDigest,
  ): HandoffMessage {
    const msg: HandoffMessage = { id: uuid(), request_id: requestId, source: this.id, target, intent, payload, context_digest: digest, timestamp: new Date().toISOString(), attempt: 1 };
    validateHandoffMessage(msg);
    return msg;
  }

  private error(requestId: string, reason: string, detail: string, ms = 0): HandoffResponse {
    return { request_id: requestId, source: this.id, status: "error", payload: { reason, detail }, metadata: { processing_time_ms: ms } };
  }
}

function stateToCustomerStatus(state: State): Omit<CustomerUpdate, "job_id"> {
  switch (state) {
    case "intake": case "classifying":
      return { status: "understanding_problem", message: "We're analyzing your request..." };
    case "confirming_classification":
      return { status: "understanding_problem", message: "We need a bit more information to help you.", action_required: "confirm_classification" };
    case "routing": case "reclassifying":
      return { status: "finding_service_provider", message: "Finding the right service provider for you..." };
    case "awaiting_availability":
      return { status: "checking_availability", message: "Checking availability with service providers..." };
    case "presenting_options":
      return { status: "ready_to_book", message: "We found available time slots for you!", action_required: "select_slot" };
    case "booking":
      return { status: "ready_to_book", message: "Confirming your booking..." };
    case "booked":
      return { status: "booked", message: "Your service has been booked!" };
    case "escalating": case "escalated":
      return { status: "connecting_with_specialist", message: "We're connecting you with a specialist who can help." };
    case "failed":
      return { status: "connecting_with_specialist", message: "We encountered an issue. A specialist will follow up." };
    default:
      return { status: "understanding_problem", message: "Processing your request..." };
  }
}
