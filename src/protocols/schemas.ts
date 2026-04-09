import { z } from "zod";


export const GeoCoordSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

export const TimeWindowSchema = z.object({
  start: z.string().datetime(),
  end: z.string().datetime(),
});

export const TimeSlotSchema = z.object({
  start: z.string().datetime(),
  end: z.string().datetime(),
  technician: z.string().optional(),
});

export const ContactInfoSchema = z.object({
  name: z.string().min(1),
  phone: z.string().min(1),
  email: z.string().email().optional(),
  address: z.string().optional(),
});

export const GeoRegionSchema = z.object({
  center: GeoCoordSchema,
  radius_km: z.number().positive(),
});

export const BusinessHoursSchema = z.object({
  days: z.array(z.number().int().min(0).max(6)),
  open: z.string().regex(/^\d{2}:\d{2}$/),
  close: z.string().regex(/^\d{2}:\d{2}$/),
});


export const IntentSchema = z.enum([
  "classify", "check_availability", "book", "decline", "escalate", "status",
]);

export const ServiceCategorySchema = z.enum([
  "plumbing", "electrical", "hvac", "general_maintenance", "unknown",
]);

export const UrgencySchema = z.enum(["emergency", "urgent", "routine"]);

export const EscalationReasonSchema = z.enum([
  "low_confidence", "multi_trade", "no_available_agents", "max_retries", "customer_request",
]);

export const DeclineReasonCodeSchema = z.enum([
  "not_my_category", "no_availability", "outside_service_area", "other",
]);


export const ClassifyPayloadSchema = z.object({
  raw_input: z.string().min(1),
  customer_location: GeoCoordSchema.optional(),
});

export const ClassifyResponseSchema = z.object({
  category: ServiceCategorySchema,
  confidence: z.number().min(0).max(1),
  subcategory: z.string().optional(),
  urgency: UrgencySchema,
  ambiguity_flag: z.boolean(),
});

export const AvailabilityPayloadSchema = z.object({
  category: ServiceCategorySchema,
  problem_summary: z.string().min(1),
  preferred_window: TimeWindowSchema.optional(),
  urgency: UrgencySchema,
});

export const AvailabilityResponseSchema = z.object({
  available: z.boolean(),
  slots: z.array(TimeSlotSchema),
  estimated_cost_range: z.tuple([z.number(), z.number()]).optional(),
  technician: z.string().optional(),
});

export const BookingPayloadSchema = z.object({
  selected_slot: TimeSlotSchema,
  customer_contact: ContactInfoSchema,
  problem_summary: z.string().min(1),
});

export const BookingResponseSchema = z.object({
  confirmation_id: z.string().min(1),
  technician: z.string().min(1),
  arrival_window: TimeWindowSchema,
  estimated_cost_range: z.tuple([z.number(), z.number()]),
});

export const EscalationPayloadSchema = z.object({
  reason: EscalationReasonSchema,
  full_digest: z.lazy(() => ContextDigestSchema),
  customer_contact: ContactInfoSchema.optional(),
});

export const DeclinePayloadSchema = z.object({
  reason: DeclineReasonCodeSchema,
  detail: z.string().optional(),
  suggested_category: ServiceCategorySchema.optional(),
});

export const StatusPayloadSchema = z.object({
  job_id: z.string().min(1),
});


export const MessagePayloadSchema = z.discriminatedUnion("intent", [
  z.object({ intent: z.literal("classify"), data: ClassifyPayloadSchema }),
  z.object({ intent: z.literal("check_availability"), data: AvailabilityPayloadSchema }),
  z.object({ intent: z.literal("book"), data: BookingPayloadSchema }),
  z.object({ intent: z.literal("decline"), data: DeclinePayloadSchema }),
  z.object({ intent: z.literal("escalate"), data: EscalationPayloadSchema }),
  z.object({ intent: z.literal("status"), data: StatusPayloadSchema }),
]);


export const DeclineReasonSchema = z.object({
  agent_id: z.string(),
  reason: DeclineReasonCodeSchema,
  detail: z.string().optional(),
});

export const ContextDigestSchema = z.object({
  original_request: z.string(),
  classification: ClassifyResponseSchema.nullable(),
  agents_contacted: z.array(z.string()),
  decline_reasons: z.array(DeclineReasonSchema),
  current_state: z.string(),
});


export const HandoffMessageSchema = z.object({
  id: z.string().uuid(),
  request_id: z.string().uuid(),
  source: z.string().min(1),
  target: z.string().min(1),
  intent: IntentSchema,
  payload: MessagePayloadSchema,
  context_digest: ContextDigestSchema,
  timestamp: z.string().datetime(),
  attempt: z.number().int().min(0),
});


export const ResponseStatusSchema = z.enum(["success", "declined", "unavailable", "error"]);

export const ResponsePayloadSchema = z.union([
  ClassifyResponseSchema,
  AvailabilityResponseSchema,
  BookingResponseSchema,
  z.object({ ticket_id: z.string(), message: z.string() }),
  z.object({ reason: z.string(), detail: z.string().optional(), suggested_category: ServiceCategorySchema.optional() }),
]);

export const HandoffResponseSchema = z.object({
  request_id: z.string().uuid(),
  source: z.string().min(1),
  status: ResponseStatusSchema,
  payload: ResponsePayloadSchema,
  metadata: z.object({
    processing_time_ms: z.number(),
    model_used: z.string().optional(),
  }),
});


export function validateHandoffMessage(data: unknown) {
  return HandoffMessageSchema.parse(data);
}

export function validateHandoffResponse(data: unknown) {
  return HandoffResponseSchema.parse(data);
}
