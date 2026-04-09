import { describe, it, expect, beforeEach } from "vitest";
import Database from "better-sqlite3";
import { SQLiteStateStore } from "../src/state/store.js";
import { isValidTransition, shouldEscalate } from "../src/state/transitions.js";
import type { ContextDigest } from "../src/protocols/handoff.js";

function makeDigest(): ContextDigest {
  return {
    original_request: "My sink is leaking",
    classification: null,
    agents_contacted: [],
    decline_reasons: [],
    current_state: "intake",
  };
}

describe("Transition Rules", () => {
  it("allows intake → classifying", () => {
    expect(isValidTransition("intake", "classifying")).toBe(true);
  });

  it("allows intake → escalating", () => {
    expect(isValidTransition("intake", "escalating")).toBe(true);
  });

  it("disallows intake → booked", () => {
    expect(isValidTransition("intake", "booked")).toBe(false);
  });

  it("allows classifying → routing", () => {
    expect(isValidTransition("classifying", "routing")).toBe(true);
  });

  it("allows classifying → confirming_classification", () => {
    expect(isValidTransition("classifying", "confirming_classification")).toBe(true);
  });

  it("allows classifying → escalating", () => {
    expect(isValidTransition("classifying", "escalating")).toBe(true);
  });

  it("allows awaiting_availability → reclassifying", () => {
    expect(isValidTransition("awaiting_availability", "reclassifying")).toBe(true);
  });

  it("allows awaiting_availability → escalating", () => {
    expect(isValidTransition("awaiting_availability", "escalating")).toBe(true);
  });

  it("allows reclassifying → routing", () => {
    expect(isValidTransition("reclassifying", "routing")).toBe(true);
  });

  it("allows escalating → escalated", () => {
    expect(isValidTransition("escalating", "escalated")).toBe(true);
  });

  it("disallows booked → anything", () => {
    expect(isValidTransition("booked", "intake")).toBe(false);
    expect(isValidTransition("booked", "escalating")).toBe(false);
  });

  it("disallows escalated → anything", () => {
    expect(isValidTransition("escalated", "intake")).toBe(false);
  });
});

describe("shouldEscalate", () => {
  it("escalates after max reclassifications", () => {
    expect(shouldEscalate(2, 1)).toEqual({ escalate: true, reason: "max_reclassifications" });
  });

  it("escalates after max step attempts", () => {
    expect(shouldEscalate(0, 4)).toEqual({ escalate: true, reason: "max_retries" });
  });

  it("does not escalate within limits", () => {
    expect(shouldEscalate(1, 2)).toEqual({ escalate: false });
  });
});

describe("SQLiteStateStore", () => {
  let store: SQLiteStateStore;

  beforeEach(() => {
    const db = new Database(":memory:");
    store = new SQLiteStateStore(db);
  });

  it("creates a job in intake state", () => {
    const job = store.createJob("job-1", makeDigest());
    expect(job.job_id).toBe("job-1");
    expect(job.current_state).toBe("intake");
    expect(job.transitions).toHaveLength(0);
  });

  it("retrieves a job by id", () => {
    store.createJob("job-1", makeDigest());
    const job = store.getJob("job-1");
    expect(job).not.toBeNull();
    expect(job?.current_state).toBe("intake");
  });

  it("returns null for nonexistent job", () => {
    expect(store.getJob("nope")).toBeNull();
  });

  it("transitions state and records transition", () => {
    store.createJob("job-1", makeDigest());
    const job = store.transition("job-1", "classifying", "classify", "coordinator");
    expect(job.current_state).toBe("classifying");
    expect(job.transitions).toHaveLength(1);
    expect(job.transitions[0]?.from).toBe("intake");
    expect(job.transitions[0]?.to).toBe("classifying");
  });

  it("allows multi-step transitions", () => {
    store.createJob("job-1", makeDigest());
    store.transition("job-1", "classifying", "classify", "coordinator");
    store.transition("job-1", "routing", "classify", "router");
    store.transition("job-1", "awaiting_availability", "check_availability", "coordinator");
    const job = store.getJob("job-1")!;
    expect(job.current_state).toBe("awaiting_availability");
    expect(job.transitions).toHaveLength(3);
  });

  it("rejects invalid transitions", () => {
    store.createJob("job-1", makeDigest());
    expect(() => store.transition("job-1", "booked", "book", "coordinator")).toThrow(
      "Invalid transition",
    );
  });

  it("throws for nonexistent job transition", () => {
    expect(() => store.transition("nope", "classifying", "classify", "coordinator")).toThrow(
      "Job nope not found",
    );
  });

  it("updates context digest", () => {
    const digest = makeDigest();
    store.createJob("job-1", digest);
    const updated = { ...digest, current_state: "classifying", classification: {
      category: "plumbing" as const,
      confidence: 0.95,
      urgency: "urgent" as const,
      ambiguity_flag: false,
    }};
    store.updateDigest("job-1", updated);
    const job = store.getJob("job-1")!;
    expect(job.context_digest.classification?.category).toBe("plumbing");
  });

  it("records transition detail", () => {
    store.createJob("job-1", makeDigest());
    store.transition("job-1", "classifying", "classify", "coordinator", "Starting classification");
    const transitions = store.getTransitions("job-1");
    expect(transitions[0]?.detail).toBe("Starting classification");
  });
});
