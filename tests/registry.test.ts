import { describe, it, expect, beforeEach } from "vitest";
import Database from "better-sqlite3";
import { InMemoryRegistry } from "../src/registry/registry.js";
import { BusinessAgent } from "../src/agents/business-agent.js";
import { HumanEscalationAgent } from "../src/agents/human-escalation.js";
import { plumberConfig, electricianConfig } from "./fixtures.js";

describe("InMemoryRegistry", () => {
  let registry: InMemoryRegistry;
  let humanAgent: HumanEscalationAgent;

  beforeEach(() => {
    registry = new InMemoryRegistry();
    const db = new Database(":memory:");
    humanAgent = new HumanEscalationAgent(db);
    registry.register(humanAgent);
    registry.register(new BusinessAgent(plumberConfig));
    registry.register(new BusinessAgent(electricianConfig));
  });

  it("finds plumbing agents for plumbing availability query", () => {
    const results = registry.findAgents({ intent: "check_availability", category: "plumbing" });
    expect(results).toHaveLength(1);
    expect(results[0]?.agent.id).toBe("plumber-test");
  });

  it("finds only human escalation for unknown category", () => {
    const results = registry.findAgents({ intent: "check_availability", category: "unknown" });
    // Human escalation doesn't handle check_availability, only escalate
    expect(results).toHaveLength(0);
  });

  it("finds human escalation for escalate intent on any category", () => {
    const results = registry.findAgents({ intent: "escalate", category: "plumbing" });
    expect(results).toHaveLength(1);
    expect(results[0]?.agent.id).toBe("human-escalation");
  });

  it("returns empty for nonexistent category+intent combos", () => {
    const results = registry.findAgents({ intent: "book", category: "unknown" });
    expect(results).toHaveLength(0);
  });

  it("deregisters agents", () => {
    registry.deregister("plumber-test");
    const results = registry.findAgents({ intent: "check_availability", category: "plumbing" });
    expect(results).toHaveLength(0);
  });

  it("getHealthyAgents filters unhealthy agents", async () => {
    const healthy = await registry.getHealthyAgents({ intent: "check_availability", category: "plumbing" });
    expect(healthy).toHaveLength(1);
    expect(healthy[0]?.agent.id).toBe("plumber-test");
  });

  it("human escalation is always lowest priority", () => {
    const results = registry.findAgents({ intent: "escalate", category: "plumbing" });
    const humanResult = results.find((r) => r.agent.id === "human-escalation");
    expect(humanResult?.score).toBe(0.1);
  });
});
