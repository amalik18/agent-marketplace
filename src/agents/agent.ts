import type {
  AgentIdentifier,
  HandoffMessage,
  HandoffResponse,
  Intent,
  ServiceCategory,
  GeoRegion,
  BusinessHours,
} from "../protocols/handoff.js";

export interface Capability {
  intent: Intent;
  categories: ServiceCategory[];
  constraints?: {
    service_area?: GeoRegion;
    hours?: BusinessHours;
  };
}

export type HealthStatus = "healthy" | "degraded" | "unhealthy";

export interface Agent {
  id: AgentIdentifier;
  capabilities: Capability[];
  handle(message: HandoffMessage): Promise<HandoffResponse>;
  healthCheck(): Promise<HealthStatus>;
}
