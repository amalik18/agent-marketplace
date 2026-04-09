import { v4 as uuid } from "uuid";
import type { HandoffMessage, ContextDigest } from "../src/protocols/handoff.js";
import type { BusinessConfig } from "../src/config/seed-businesses.js";

// ── Time slot constants ──────────────────────────────────────────────

export const NOW = new Date().toISOString();

export const TOMORROW_9AM = new Date(Date.now() + 86400000)
  .toISOString()
  .replace(/T.*/, "T09:00:00.000Z");

export const TOMORROW_11AM = new Date(Date.now() + 86400000)
  .toISOString()
  .replace(/T.*/, "T11:00:00.000Z");

export const TOMORROW_1PM = new Date(Date.now() + 86400000)
  .toISOString()
  .replace(/T.*/, "T13:00:00.000Z");

export const TOMORROW_3PM = new Date(Date.now() + 86400000)
  .toISOString()
  .replace(/T.*/, "T15:00:00.000Z");

// ── Shared BusinessConfig objects ────────────────────────────────────

export const plumberConfig: BusinessConfig = {
  id: "plumber-test",
  name: "Test Plumbing",
  categories: ["plumbing"],
  slots: [
    { start: TOMORROW_9AM, end: TOMORROW_11AM, technician: "Test Tech" },
  ],
  pricing: { plumbing: [100, 300] } as BusinessConfig["pricing"],
  hours: { days: [1, 2, 3, 4, 5], open: "08:00", close: "18:00" },
};

export const electricianConfig: BusinessConfig = {
  id: "electrician-test",
  name: "Test Electrical",
  categories: ["electrical"],
  slots: [
    { start: TOMORROW_9AM, end: TOMORROW_11AM, technician: "Bob" },
  ],
  pricing: { electrical: [80, 250] } as BusinessConfig["pricing"],
  hours: { days: [1, 2, 3, 4, 5], open: "08:00", close: "18:00" },
};

export const hvacConfig: BusinessConfig = {
  id: "hvac-test",
  name: "Test HVAC",
  categories: ["hvac"],
  slots: [
    { start: TOMORROW_9AM, end: TOMORROW_11AM, technician: "Alice" },
  ],
  pricing: { hvac: [200, 600] } as BusinessConfig["pricing"],
  hours: { days: [1, 2, 3, 4, 5, 6], open: "08:00", close: "20:00" },
};

// Coordinator tests use slightly different configs (different ids/names/extra slots)
export const coordinatorPlumberConfig: BusinessConfig = {
  id: "plumber-joe",
  name: "Joe's Plumbing",
  categories: ["plumbing"],
  slots: [
    { start: TOMORROW_9AM, end: TOMORROW_11AM, technician: "Joe Smith" },
    { start: TOMORROW_1PM, end: TOMORROW_3PM, technician: "Joe Smith" },
  ],
  pricing: { plumbing: [150, 400] } as BusinessConfig["pricing"],
  hours: { days: [1, 2, 3, 4, 5], open: "08:00", close: "18:00" },
};

export const coordinatorElectricianConfig: BusinessConfig = {
  id: "electrician-bob",
  name: "Bob's Electrical",
  categories: ["electrical"],
  slots: [
    { start: TOMORROW_9AM, end: TOMORROW_11AM, technician: "Bob Jones" },
  ],
  pricing: { electrical: [100, 350] } as BusinessConfig["pricing"],
  hours: { days: [1, 2, 3, 4, 5], open: "07:00", close: "17:00" },
  declineKeywords: [
    { keyword: "ac", suggestedCategory: "hvac", detail: "Flickering with AC is an HVAC issue" },
  ],
};

export const coordinatorHvacConfig: BusinessConfig = {
  id: "hvac-alice",
  name: "Alice's HVAC",
  categories: ["hvac"],
  slots: [
    { start: TOMORROW_9AM, end: TOMORROW_11AM, technician: "Alice Chen" },
  ],
  pricing: { hvac: [200, 600] } as BusinessConfig["pricing"],
  hours: { days: [1, 2, 3, 4, 5, 6], open: "08:00", close: "20:00" },
};

// ── Shared helper functions ──────────────────────────────────────────

export function makeDigest(overrides: Partial<ContextDigest> = {}): ContextDigest {
  return {
    original_request: overrides.original_request ?? "test request",
    classification: null,
    agents_contacted: [],
    decline_reasons: [],
    current_state: "intake",
    ...overrides,
  };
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
    context_digest: makeDigest({ original_request: input }),
    timestamp: new Date().toISOString(),
    attempt: 1,
  };
}
