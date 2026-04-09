import type { Intent } from "../protocols/handoff.js";

export type State =
  | "intake"
  | "classifying"
  | "confirming_classification"
  | "routing"
  | "awaiting_availability"
  | "presenting_options"
  | "booking"
  | "booked"
  | "reclassifying"
  | "escalating"
  | "escalated"
  | "failed";

export interface StateTransition {
  from: State;
  to: State;
  trigger: Intent;
  agent: string;
  timestamp: string;
  detail?: string;
}

// Valid transitions: Map<from_state, Set<to_state>>
const VALID_TRANSITIONS: Map<State, Set<State>> = new Map([
  ["intake", new Set<State>(["classifying", "escalating"])],
  ["classifying", new Set<State>(["routing", "confirming_classification", "escalating"])],
  ["confirming_classification", new Set<State>(["classifying", "escalating"])],
  ["routing", new Set<State>(["awaiting_availability", "escalating"])],
  ["awaiting_availability", new Set<State>(["presenting_options", "reclassifying", "escalating"])],
  ["presenting_options", new Set<State>(["booking", "escalating"])],
  ["booking", new Set<State>(["booked", "escalating", "failed"])],
  ["reclassifying", new Set<State>(["routing", "escalating"])],
  ["escalating", new Set<State>(["escalated", "failed"])],
]);

export const MAX_RECLASSIFICATIONS = 2;
export const MAX_STEP_ATTEMPTS = 3;

export function isValidTransition(from: State, to: State): boolean {
  const allowed = VALID_TRANSITIONS.get(from);
  return allowed?.has(to) ?? false;
}

export function shouldEscalate(
  reclassifyCount: number,
  stepAttempts: number,
): { escalate: boolean; reason?: string } {
  if (reclassifyCount >= MAX_RECLASSIFICATIONS) {
    return { escalate: true, reason: "max_reclassifications" };
  }
  if (stepAttempts > MAX_STEP_ATTEMPTS) {
    return { escalate: true, reason: "max_retries" };
  }
  return { escalate: false };
}
