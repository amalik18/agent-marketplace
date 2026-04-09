import type { ServiceCategory } from "../protocols/handoff.js";
import type { DeclineReason } from "../protocols/handoff.js";

const ALL_CATEGORIES: Array<{ id: ServiceCategory; description: string }> = [
  { id: "plumbing", description: "Water supply, drainage, pipes, faucets, toilets, water heaters, gas lines, sump pumps" },
  { id: "electrical", description: "Wiring, outlets, circuit breakers, lighting fixtures, electrical panels, generators" },
  { id: "hvac", description: "Heating, ventilation, air conditioning, furnaces, thermostats, ductwork, refrigerant" },
  { id: "general_maintenance", description: "Painting, drywall, carpentry, doors, windows, general repairs, handyman work" },
];

export function buildClassificationSystemPrompt(excludeCategories: ServiceCategory[] = []): string {
  const available = ALL_CATEGORIES.filter(c => !excludeCategories.includes(c.id));

  if (available.length === 0) {
    return `No service categories are available. Classify as "unknown".`;
  }

  const categoryList = available.map(c => `- **${c.id}**: ${c.description}`).join("\n");

  let prompt = `You are a home service request classifier. Analyze the customer's problem description and classify it into the most appropriate service category.

Available service categories:
${categoryList}

IMPORTANT: Always pick the best-fit category from the list above. Only use "unknown" as an absolute last resort when the request is completely unrelated to home services. Most requests will clearly fit one category.

Classification guidelines:
- Assess urgency: "emergency" for immediate safety risks (gas leaks, flooding, electrical hazards), "urgent" for problems causing ongoing damage, "routine" for standard maintenance.
- Set ambiguity_flag to true ONLY when the problem genuinely could belong to two different categories (e.g., "smell near water heater" could be gas/plumbing or electrical). Most requests are not ambiguous.
- Confidence: use 0.85+ for clear cases (most requests), 0.6-0.85 for somewhat ambiguous cases, below 0.5 only when you truly cannot determine the category.
- If the problem involves multiple trades, pick the primary category with high confidence and set ambiguity_flag to true. Do NOT use "unknown" for multi-trade issues.`;

  if (excludeCategories.length > 0) {
    prompt += `\n\nDo NOT use these categories (they were already tried and rejected): ${excludeCategories.join(", ")}. You MUST pick a different category.`;
  }

  return prompt;
}

export function buildClassifyToolSchema(excludeCategories: ServiceCategory[] = []) {
  const allowedCategories = ALL_CATEGORIES
    .filter(c => !excludeCategories.includes(c.id))
    .map(c => c.id as string);
  allowedCategories.push("unknown");

  return {
    name: "classify_request",
    description: "Classify a home service request into a category with confidence and urgency assessment",
    input_schema: {
      type: "object" as const,
      properties: {
        category: {
          type: "string",
          enum: allowedCategories,
          description: "The service category that best matches the customer's problem",
        },
        confidence: {
          type: "number",
          minimum: 0,
          maximum: 1,
          description: "Confidence score from 0 to 1",
        },
        subcategory: {
          type: "string",
          description: "Optional more specific subcategory (e.g., 'drain_cleaning', 'circuit_breaker')",
        },
        urgency: {
          type: "string",
          enum: ["emergency", "urgent", "routine"],
          description: "How urgent the request is",
        },
        ambiguity_flag: {
          type: "boolean",
          description: "True if the problem could reasonably belong to multiple categories",
        },
      },
      required: ["category", "confidence", "urgency", "ambiguity_flag"],
    },
  };
}

export function buildReclassifyInput(originalRequest: string, declineReasons: DeclineReason[]): string {
  const reasons = declineReasons
    .map(d => `${d.agent_id} declined: ${d.detail ?? d.reason}`)
    .join("; ");
  return `${originalRequest}\n\nContext: The previous classification was rejected. ${reasons}. Please classify into a DIFFERENT category.`;
}
