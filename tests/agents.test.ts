import { describe, it, expect, beforeEach } from "vitest";
import { v4 as uuid } from "uuid";
import Database from "better-sqlite3";
import { BusinessAgent } from "../src/agents/business-agent.js";
import { HumanEscalationAgent } from "../src/agents/human-escalation.js";
import type { HandoffMessage } from "../src/protocols/handoff.js";
import { NOW, TOMORROW_9AM, TOMORROW_11AM, plumberConfig, makeDigest } from "./fixtures.js";

function makeMsg(overrides: Partial<HandoffMessage> & Pick<HandoffMessage, "intent" | "payload">): HandoffMessage {
  return {
    id: uuid(),
    request_id: uuid(),
    source: "coordinator",
    target: "plumber-test",
    context_digest: makeDigest(),
    timestamp: NOW,
    attempt: 1,
    ...overrides,
  };
}

describe("BusinessAgent", () => {
  let agent: BusinessAgent;

  beforeEach(() => {
    agent = new BusinessAgent(plumberConfig);
  });

  it("returns available slots for matching category", async () => {
    const msg = makeMsg({
      intent: "check_availability",
      payload: {
        intent: "check_availability",
        data: {
          category: "plumbing",
          problem_summary: "Leaky sink",
          urgency: "routine",
        },
      },
    });

    const resp = await agent.handle(msg);
    expect(resp.status).toBe("success");
    expect("available" in resp.payload && resp.payload.available).toBe(true);
  });

  it("declines when category doesn't match", async () => {
    const msg = makeMsg({
      intent: "check_availability",
      payload: {
        intent: "check_availability",
        data: {
          category: "electrical",
          problem_summary: "Flickering lights",
          urgency: "routine",
        },
      },
    });

    const resp = await agent.handle(msg);
    expect(resp.status).toBe("declined");
  });

  it("returns unavailable when no slots match preferred window", async () => {
    const msg = makeMsg({
      intent: "check_availability",
      payload: {
        intent: "check_availability",
        data: {
          category: "plumbing",
          problem_summary: "Leaky sink",
          urgency: "routine",
          preferred_window: {
            start: "2020-01-01T06:00:00.000Z",
            end: "2020-01-01T07:00:00.000Z",
          },
        },
      },
    });

    const resp = await agent.handle(msg);
    expect(resp.status).toBe("unavailable");
  });

  it("books a valid slot", async () => {
    const msg = makeMsg({
      intent: "book",
      payload: {
        intent: "book",
        data: {
          selected_slot: { start: TOMORROW_9AM, end: TOMORROW_11AM, technician: "Test Tech" },
          customer_contact: { name: "Jane", phone: "555-0001" },
          problem_summary: "Leaky sink",
        },
      },
    });

    const resp = await agent.handle(msg);
    expect(resp.status).toBe("success");
    expect("confirmation_id" in resp.payload).toBe(true);
  });

  it("rejects booking for nonexistent slot", async () => {
    const msg = makeMsg({
      intent: "book",
      payload: {
        intent: "book",
        data: {
          selected_slot: { start: "2099-01-01T09:00:00.000Z", end: "2099-01-01T11:00:00.000Z" },
          customer_contact: { name: "Jane", phone: "555-0001" },
          problem_summary: "Leaky sink",
        },
      },
    });

    const resp = await agent.handle(msg);
    expect(resp.status).toBe("error");
  });

  it("reports healthy", async () => {
    expect(await agent.healthCheck()).toBe("healthy");
  });
});

describe("HumanEscalationAgent", () => {
  let agent: HumanEscalationAgent;
  let db: Database.Database;

  beforeEach(() => {
    db = new Database(":memory:");
    agent = new HumanEscalationAgent(db);
  });

  it("accepts escalation and returns ticket", async () => {
    const digest = makeDigest();
    const msg = makeMsg({
      intent: "escalate",
      target: "human-escalation",
      payload: {
        intent: "escalate",
        data: {
          reason: "low_confidence",
          full_digest: digest,
        },
      },
    });

    const resp = await agent.handle(msg);
    expect(resp.status).toBe("success");
    expect("ticket_id" in resp.payload).toBe(true);
  });

  it("persists escalation to SQLite queue", async () => {
    const msg = makeMsg({
      intent: "escalate",
      target: "human-escalation",
      payload: {
        intent: "escalate",
        data: {
          reason: "no_available_agents",
          full_digest: makeDigest(),
        },
      },
    });

    await agent.handle(msg);
    const queue = agent.getQueue();
    expect(queue).toHaveLength(1);
    expect(queue[0]?.reason).toBe("no_available_agents");
    expect(queue[0]?.status).toBe("pending");
  });

  it("rejects non-escalation intents", async () => {
    const msg = makeMsg({
      intent: "classify",
      target: "human-escalation",
      payload: {
        intent: "classify",
        data: { raw_input: "test" },
      },
    });

    const resp = await agent.handle(msg);
    expect(resp.status).toBe("error");
  });

  it("reports healthy", async () => {
    expect(await agent.healthCheck()).toBe("healthy");
  });
});
