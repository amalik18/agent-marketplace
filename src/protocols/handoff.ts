export type Intent = "classify" | "check_availability" | "book" | "decline" | "escalate" | "status";

export type ServiceCategory = "plumbing" | "electrical" | "hvac" | "general_maintenance" | "unknown";

export type Urgency = "emergency" | "urgent" | "routine";

export type AgentIdentifier = string;

export interface GeoCoord {
  lat: number;
  lng: number;
}

export interface TimeWindow {
  start: string;
  end: string;
}

export interface TimeSlot {
  start: string;
  end: string;
  technician?: string;
}

export interface ContactInfo {
  name: string;
  phone: string;
  email?: string;
  address?: string;
}

export interface GeoRegion {
  center: GeoCoord;
  radius_km: number;
}

export interface BusinessHours {
  days: number[]; // 0=Sun, 6=Sat
  open: string;
  close: string;
}

export interface DeclineReason {
  agent_id: AgentIdentifier;
  reason: "not_my_category" | "no_availability" | "outside_service_area" | "other";
  detail?: string;
}

export interface ClassifyPayload {
  raw_input: string;
  customer_location?: GeoCoord;
}

export interface ClassifyResponse {
  category: ServiceCategory;
  confidence: number;
  subcategory?: string;
  urgency: Urgency;
  ambiguity_flag: boolean;
}

export interface AvailabilityPayload {
  category: ServiceCategory;
  problem_summary: string;
  preferred_window?: TimeWindow;
  urgency: Urgency;
}

export interface AvailabilityResponse {
  available: boolean;
  slots: TimeSlot[];
  estimated_cost_range?: [number, number];
  technician?: string;
}

export interface BookingPayload {
  selected_slot: TimeSlot;
  customer_contact: ContactInfo;
  problem_summary: string;
}

export interface BookingResponse {
  confirmation_id: string;
  technician: string;
  arrival_window: TimeWindow;
  estimated_cost_range: [number, number];
}

export type EscalationReason =
  | "low_confidence"
  | "multi_trade"
  | "no_available_agents"
  | "max_retries"
  | "customer_request";

export interface EscalationPayload {
  reason: EscalationReason;
  full_digest: ContextDigest;
  customer_contact?: ContactInfo;
}

export interface DeclinePayload {
  reason: "not_my_category" | "no_availability" | "outside_service_area" | "other";
  detail?: string;
  suggested_category?: ServiceCategory;
}

export interface StatusPayload {
  job_id: string;
}

export type MessagePayload =
  | { intent: "classify"; data: ClassifyPayload }
  | { intent: "check_availability"; data: AvailabilityPayload }
  | { intent: "book"; data: BookingPayload }
  | { intent: "decline"; data: DeclinePayload }
  | { intent: "escalate"; data: EscalationPayload }
  | { intent: "status"; data: StatusPayload };

export interface ContextDigest {
  original_request: string;
  classification: ClassifyResponse | null;
  agents_contacted: AgentIdentifier[];
  decline_reasons: DeclineReason[];
  current_state: string;
}

export interface HandoffMessage {
  id: string;
  request_id: string;
  source: AgentIdentifier;
  target: AgentIdentifier;
  intent: Intent;
  payload: MessagePayload;
  context_digest: ContextDigest;
  timestamp: string;
  attempt: number;
}

export type ResponseStatus = "success" | "declined" | "unavailable" | "error";

export type ResponsePayload =
  | ClassifyResponse
  | AvailabilityResponse
  | BookingResponse
  | { ticket_id: string; message: string }
  | { reason: string; detail?: string; suggested_category?: ServiceCategory };

export interface HandoffResponse {
  request_id: string;
  source: AgentIdentifier;
  status: ResponseStatus;
  payload: ResponsePayload;
  metadata: {
    processing_time_ms: number;
    model_used?: string;
  };
}
