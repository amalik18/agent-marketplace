import { v4 as uuid } from "uuid";
import Database from "better-sqlite3";
import { Coordinator } from "../../src/agents/coordinator.js";
import { BusinessAgent } from "../../src/agents/business-agent.js";
import { HumanEscalationAgent } from "../../src/agents/human-escalation.js";
import { LLMRouter } from "../../src/router/router.js";
import { InMemoryRegistry } from "../../src/registry/registry.js";
import { SQLiteStateStore } from "../../src/state/store.js";
import { AnthropicLLMClient, createScenarioMock } from "../../src/llm/client.js";
import { BUSINESSES } from "../../src/config/seed-businesses.js";
import type { HandoffMessage, ContextDigest } from "../../src/protocols/handoff.js";
import type { BusinessConfig } from "../../src/config/seed-businesses.js";
import fs from "node:fs";
import path from "node:path";

export interface ScenarioSetup {
  coordinator: Coordinator;
  stateStore: SQLiteStateStore;
  registry: InMemoryRegistry;
  db: Database.Database;
}

export function createSetup(businessOverrides?: BusinessConfig[]): ScenarioSetup {
  const useLive = process.env.USE_LIVE_LLM === "true";
  const db = new Database(":memory:");
  const llm = useLive ? new AnthropicLLMClient() : createScenarioMock();
  const router = new LLMRouter(llm);
  const registry = new InMemoryRegistry();
  const stateStore = new SQLiteStateStore(db);

  registry.register(new HumanEscalationAgent(db));
  const businesses = businessOverrides ?? BUSINESSES;
  for (const config of businesses) {
    registry.register(new BusinessAgent(config));
  }

  const coordinator = new Coordinator(router, registry, stateStore);
  return { coordinator, stateStore, registry, db };
}

export function makeClassifyMsg(input: string, requestId?: string): HandoffMessage {
  const rid = requestId ?? uuid();
  return {
    id: uuid(),
    request_id: rid,
    source: "customer",
    target: "coordinator",
    intent: "classify",
    payload: { intent: "classify", data: { raw_input: input } },
    context_digest: {
      original_request: input,
      classification: null,
      agents_contacted: [],
      decline_reasons: [],
      current_state: "intake",
    },
    timestamp: new Date().toISOString(),
    attempt: 1,
  };
}

export function makeBookMsg(
  requestId: string,
  slot: { start: string; end: string; technician?: string },
  contact: { name: string; phone: string },
  summary: string,
  digest: ContextDigest,
): HandoffMessage {
  return {
    id: uuid(),
    request_id: requestId,
    source: "customer",
    target: "coordinator",
    intent: "book",
    payload: {
      intent: "book",
      data: {
        selected_slot: slot,
        customer_contact: contact,
        problem_summary: summary,
      },
    },
    context_digest: digest,
    timestamp: new Date().toISOString(),
    attempt: 1,
  };
}

export interface ScenarioTranscript {
  scenario: string;
  description: string;
  input: string;
  steps: Array<{
    step: number;
    action: string;
    request?: unknown;
    response?: unknown;
    state?: string;
  }>;
  final_state: string;
  transitions: unknown[];
}

export function saveTranscript(transcript: ScenarioTranscript): void {
  const dir = path.resolve(import.meta.dirname, "../../transcripts");
  fs.mkdirSync(dir, { recursive: true });
  const filePath = path.join(dir, `${transcript.scenario}.json`);
  fs.writeFileSync(filePath, JSON.stringify(transcript, null, 2));
  console.log(`\nTranscript saved to ${filePath}`);
}

export function printStep(step: number, action: string, data?: unknown): void {
  console.log(`\n--- Step ${step}: ${action} ---`);
  if (data) {
    console.log(JSON.stringify(data, null, 2));
  }
}
