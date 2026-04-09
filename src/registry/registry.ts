import type { ServiceCategory, Intent } from "../protocols/handoff.js";
import type { Agent } from "../agents/agent.js";

export interface CapabilityQuery {
  intent: Intent;
  category: ServiceCategory;
}

export interface RankedAgent {
  agent: Agent;
  score: number;
}

export interface AgentRegistry {
  register(agent: Agent): void;
  deregister(agentId: string): void;
  findAgents(query: CapabilityQuery): RankedAgent[];
  getHealthyAgents(query: CapabilityQuery): Promise<RankedAgent[]>;
}

// Stub — at 10+ businesses this becomes w1*proximity + w2*availability + w3*rating + w4*price
function score(agent: Agent, _query: CapabilityQuery): number {
  return agent.id === "human-escalation" ? 0.1 : 1.0;
}

export class InMemoryRegistry implements AgentRegistry {
  private agents = new Map<string, Agent>();

  register(agent: Agent): void {
    this.agents.set(agent.id, agent);
  }

  deregister(agentId: string): void {
    this.agents.delete(agentId);
  }

  findAgents(query: CapabilityQuery): RankedAgent[] {
    const results: RankedAgent[] = [];

    for (const agent of this.agents.values()) {
      const matches = agent.capabilities.some(
        (cap) =>
          cap.intent === query.intent &&
          cap.categories.includes(query.category),
      );
      if (matches) {
        results.push({ agent, score: score(agent, query) });
      }
    }

    return results.sort((a, b) => b.score - a.score);
  }

  async getHealthyAgents(query: CapabilityQuery): Promise<RankedAgent[]> {
    const candidates = this.findAgents(query);
    const healthy: RankedAgent[] = [];

    for (const ranked of candidates) {
      const status = await ranked.agent.healthCheck();
      if (status !== "unhealthy") {
        healthy.push(ranked);
      }
    }

    return healthy;
  }

  getAll(): Agent[] {
    return Array.from(this.agents.values());
  }
}
