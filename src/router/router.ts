import type Anthropic from "@anthropic-ai/sdk";
import type { ClassifyResponse, ContextDigest, ServiceCategory } from "../protocols/handoff.js";
import { ClassifyResponseSchema } from "../protocols/schemas.js";
import type { AgentRegistry, RankedAgent } from "../registry/registry.js";
import type { LLMClient } from "../llm/client.js";
import { buildClassificationSystemPrompt, buildClassifyToolSchema } from "./classification-prompt.js";

export interface RoutingDecision {
  agents: RankedAgent[];
  escalate: boolean;
  escalation_reason?: string;
  needs_clarification: boolean;
  clarification_question?: string;
}

const CONFIDENCE_ESCALATE = 0.5;
const CONFIDENCE_CLARIFY = 0.7;

export interface Router {
  classify(input: string, context?: ContextDigest): Promise<ClassifyResponse>;
  route(classification: ClassifyResponse, registry: AgentRegistry, context: ContextDigest): Promise<RoutingDecision>;
}

export class LLMRouter implements Router {
  constructor(private llm: LLMClient) {}

  async classify(input: string, context?: ContextDigest): Promise<ClassifyResponse> {
    // Collect categories that were already tried and declined
    const excludeCategories: ServiceCategory[] = (context?.decline_reasons ?? [])
      .filter(d => d.reason === "not_my_category")
      .map(() => context?.classification?.category)
      .filter((c): c is ServiceCategory => c !== undefined);

    const systemPrompt = buildClassificationSystemPrompt(excludeCategories);
    const toolSchema = buildClassifyToolSchema(excludeCategories);
    const raw = await this.llm.classify(systemPrompt, input, toolSchema as Anthropic.Tool);
    return ClassifyResponseSchema.parse(raw);
  }

  async route(classification: ClassifyResponse, registry: AgentRegistry, context: ContextDigest): Promise<RoutingDecision> {
    if (classification.confidence < CONFIDENCE_ESCALATE) {
      return { agents: [], escalate: true, escalation_reason: "low_confidence", needs_clarification: false };
    }

    if (classification.confidence < CONFIDENCE_CLARIFY && classification.ambiguity_flag) {
      if (context.current_state === "confirming_classification") {
        return { agents: [], escalate: true, escalation_reason: "low_confidence", needs_clarification: false };
      }
      return {
        agents: [], escalate: false, needs_clarification: true,
        clarification_question: clarificationQuestion(classification),
      };
    }

    const agents = registry.findAgents({ intent: "check_availability", category: classification.category })
      .filter(a => a.agent.id !== "human-escalation");

    if (agents.length === 0) {
      return { agents: [], escalate: true, escalation_reason: "no_available_agents", needs_clarification: false };
    }

    return { agents, escalate: false, needs_clarification: false };
  }
}

function clarificationQuestion(classification: ClassifyResponse): string {
  if (classification.subcategory === "gas_line") {
    return "Could you describe the smell more specifically? Is it a gas/sulfur smell (like rotten eggs) or more of a burning/electrical smell?";
  }
  switch (classification.category) {
    case "plumbing": return "Can you provide more details? Is the issue related to water flow, drainage, or gas supply?";
    case "electrical": return "Can you describe the issue more? Does it involve outlets, lights, or appliances?";
    case "hvac": return "Is the issue with heating, cooling, or ventilation?";
    default: return "Could you provide more details about the problem so we can connect you with the right specialist?";
  }
}
