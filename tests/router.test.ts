import { describe, it, expect, beforeEach } from "vitest";
import Database from "better-sqlite3";
import { LLMRouter } from "../src/router/router.js";
import { MockLLMClient, createScenarioMock } from "../src/llm/client.js";
import { InMemoryRegistry } from "../src/registry/registry.js";
import { BusinessAgent } from "../src/agents/business-agent.js";
import { HumanEscalationAgent } from "../src/agents/human-escalation.js";
import { plumberConfig, makeDigest } from "./fixtures.js";

describe("LLMRouter", () => {
  let router: LLMRouter;
  let registry: InMemoryRegistry;
  let mock: MockLLMClient;

  beforeEach(() => {
    mock = createScenarioMock();
    router = new LLMRouter(mock);
    registry = new InMemoryRegistry();
    const db = new Database(":memory:");
    registry.register(new HumanEscalationAgent(db));
    registry.register(new BusinessAgent(plumberConfig));
  });

  describe("classify", () => {
    it("classifies a clear plumbing request", async () => {
      const result = await router.classify("My kitchen sink is leaking and water is pooling");
      expect(result.category).toBe("plumbing");
      expect(result.confidence).toBeGreaterThan(0.9);
      expect(result.ambiguity_flag).toBe(false);
    });

    it("classifies ambiguous request with flag", async () => {
      const result = await router.classify("There's a weird smell near my water heater");
      expect(result.ambiguity_flag).toBe(true);
      expect(result.confidence).toBeLessThan(0.7);
    });

    it("classifies multi-trade emergency as unknown", async () => {
      const result = await router.classify("I have water damage in my ceiling, mold smell");
      expect(result.category).toBe("unknown");
      expect(result.confidence).toBeLessThan(0.5);
    });
  });

  describe("route", () => {
    it("routes to business agent for high-confidence classification", async () => {
      const classification = {
        category: "plumbing" as const,
        confidence: 0.95,
        urgency: "urgent" as const,
        ambiguity_flag: false,
      };
      const decision = await router.route(classification, registry, makeDigest());
      expect(decision.escalate).toBe(false);
      expect(decision.needs_clarification).toBe(false);
      expect(decision.agents).toHaveLength(1);
      expect(decision.agents[0]?.agent.id).toBe("plumber-test");
    });

    it("escalates for very low confidence", async () => {
      const classification = {
        category: "unknown" as const,
        confidence: 0.25,
        urgency: "emergency" as const,
        ambiguity_flag: true,
      };
      const decision = await router.route(classification, registry, makeDigest());
      expect(decision.escalate).toBe(true);
      expect(decision.escalation_reason).toBe("low_confidence");
    });

    it("requests clarification for ambiguous moderate confidence", async () => {
      const classification = {
        category: "plumbing" as const,
        confidence: 0.55,
        subcategory: "gas_line",
        urgency: "urgent" as const,
        ambiguity_flag: true,
      };
      const decision = await router.route(classification, registry, makeDigest());
      expect(decision.needs_clarification).toBe(true);
      expect(decision.clarification_question).toBeDefined();
    });

    it("escalates on second clarification round with low confidence", async () => {
      const classification = {
        category: "plumbing" as const,
        confidence: 0.55,
        urgency: "urgent" as const,
        ambiguity_flag: true,
      };
      const decision = await router.route(
        classification,
        registry,
        makeDigest({ current_state: "confirming_classification" }),
      );
      expect(decision.escalate).toBe(true);
    });

    it("escalates when no business agents available for category", async () => {
      const classification = {
        category: "hvac" as const,
        confidence: 0.9,
        urgency: "routine" as const,
        ambiguity_flag: false,
      };
      const decision = await router.route(classification, registry, makeDigest());
      expect(decision.escalate).toBe(true);
      expect(decision.escalation_reason).toBe("no_available_agents");
    });
  });
});
