import { v4 as uuid } from "uuid";
import type {
  HandoffMessage,
  HandoffResponse,
  AvailabilityPayload,
  BookingPayload,
} from "../protocols/handoff.js";
import { validateHandoffMessage } from "../protocols/schemas.js";
import type { Agent, Capability, HealthStatus } from "./agent.js";
import type { BusinessConfig } from "../config/seed-businesses.js";

export class BusinessAgent implements Agent {
  readonly id;
  readonly capabilities: Capability[];
  private config;

  constructor(config: BusinessConfig) {
    this.id = config.id;
    this.config = config;
    this.capabilities = [
      { intent: "check_availability", categories: config.categories, constraints: { service_area: config.service_area, hours: config.hours } },
      { intent: "book", categories: config.categories },
    ];
  }

  private resp(message: HandoffMessage, start: number, partial: Omit<HandoffResponse, "request_id" | "source" | "metadata">): HandoffResponse {
    return { request_id: message.request_id, source: this.id, ...partial, metadata: { processing_time_ms: Date.now() - start } };
  }

  async handle(message: HandoffMessage): Promise<HandoffResponse> {
    validateHandoffMessage(message);
    const start = Date.now();

    if (message.payload.intent === "check_availability")
      return this.checkAvailability(message, message.payload.data, start);
    if (message.payload.intent === "book")
      return this.book(message, message.payload.data, start);

    return this.resp(message, start, {
      status: "error",
      payload: { reason: "unsupported_intent", detail: `${this.id} does not handle ${message.intent}` },
    });
  }

  private checkAvailability(message: HandoffMessage, data: AvailabilityPayload, start: number): HandoffResponse {
    // Cross-trade keyword check — e.g. electrician declines "AC" problems
    if (this.config.declineKeywords) {
      const lower = data.problem_summary.toLowerCase();
      const match = this.config.declineKeywords.find(dk => lower.includes(dk.keyword.toLowerCase()));
      if (match) {
        return this.resp(message, start, {
          status: "declined",
          payload: { reason: "not_my_category", detail: match.detail, suggested_category: match.suggestedCategory },
        });
      }
    }

    if (!this.config.categories.includes(data.category)) {
      return this.resp(message, start, {
        status: "declined",
        payload: { reason: "not_my_category", detail: `${this.id} does not handle ${data.category}` },
      });
    }

    let slots = this.config.slots;
    if (data.preferred_window) {
      const wStart = new Date(data.preferred_window.start).getTime();
      const wEnd = new Date(data.preferred_window.end).getTime();
      slots = slots.filter(s => {
        const a = new Date(s.start).getTime(), b = new Date(s.end).getTime();
        return a >= wStart && b <= wEnd;
      });
    }

    if (slots.length === 0) {
      return this.resp(message, start, { status: "unavailable", payload: { available: false, slots: [] } });
    }

    const cost = this.config.pricing[data.category];
    return this.resp(message, start, {
      status: "success",
      payload: {
        available: true,
        slots,
        ...(cost && { estimated_cost_range: cost }),
        technician: slots[0]?.technician,
      },
    });
  }

  private book(message: HandoffMessage, data: BookingPayload, start: number): HandoffResponse {
    const slot = this.config.slots.find(s => s.start === data.selected_slot.start && s.end === data.selected_slot.end);
    if (!slot) {
      return this.resp(message, start, {
        status: "error",
        payload: { reason: "invalid_slot", detail: "Selected time slot is not available" },
      });
    }

    const category = this.config.categories[0] ?? "general_maintenance";
    return this.resp(message, start, {
      status: "success",
      payload: {
        confirmation_id: `BOOK-${uuid().slice(0, 8).toUpperCase()}`,
        technician: slot.technician ?? this.config.name,
        arrival_window: { start: data.selected_slot.start, end: data.selected_slot.end },
        estimated_cost_range: (this.config.pricing[category] ?? [0, 0]) as [number, number],
      },
    });
  }

  async healthCheck(): Promise<HealthStatus> {
    return "healthy";
  }
}
