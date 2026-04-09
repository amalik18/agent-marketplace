import Anthropic from "@anthropic-ai/sdk";
import type { ClassifyResponse } from "../protocols/handoff.js";

export interface LLMClient {
  classify(systemPrompt: string, userMessage: string, tool: Anthropic.Tool): Promise<ClassifyResponse>;
}

const DEFAULT_MODELS = [
  "claude-sonnet-4-5-20250929",
  "claude-sonnet-4-20250514",
  "claude-haiku-4-5-20251001",
];

const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 1000;

export class AnthropicLLMClient implements LLMClient {
  private client: Anthropic;
  private models: string[];

  constructor(apiKey?: string, model?: string) {
    this.client = new Anthropic({ apiKey });
    const primary = model ?? process.env.ANTHROPIC_MODEL ?? DEFAULT_MODELS[0]!;
    // Build fallback chain: primary model first, then defaults (deduplicated)
    this.models = [primary, ...DEFAULT_MODELS.filter((m) => m !== primary)];
  }

  async classify(
    systemPrompt: string,
    userMessage: string,
    tool: Anthropic.Tool,
  ): Promise<ClassifyResponse> {
    let lastError: Error | null = null;

    for (const model of this.models) {
      for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
        const start = Date.now();
        console.log(`[LLM] Classifying: "${userMessage.slice(0, 80)}..." using ${model} (attempt ${attempt}/${MAX_RETRIES})`);

        try {
          const response = await this.client.messages.create({
            model,
            max_tokens: 1024,
            system: systemPrompt,
            tools: [tool],
            tool_choice: { type: "tool", name: tool.name },
            messages: [{ role: "user", content: userMessage }],
          });

          const elapsed = Date.now() - start;
          console.log(`[LLM] Response received in ${elapsed}ms (model: ${model}, stop_reason: ${response.stop_reason})`);

          const toolBlock = response.content.find((block) => block.type === "tool_use");
          if (!toolBlock || toolBlock.type !== "tool_use") {
            console.error("[LLM] No tool_use block in response:", JSON.stringify(response.content));
            throw new Error("LLM did not return a tool use response");
          }

          console.log(`[LLM] Classification result:`, JSON.stringify(toolBlock.input));
          return toolBlock.input as ClassifyResponse;
        } catch (err) {
          const elapsed = Date.now() - start;
          const isOverloaded = (err as { status?: number }).status === 529;
          const isRateLimit = (err as { status?: number }).status === 429;
          const isRetryable = isOverloaded || isRateLimit;

          console.warn(`[LLM] ${isRetryable ? "Retryable error" : "Error"} after ${elapsed}ms (${model}, attempt ${attempt}): ${(err as Error).message}`);
          lastError = err as Error;

          if (!isRetryable) break; // Non-retryable error, try next model
          if (attempt < MAX_RETRIES) {
            const delay = RETRY_DELAY_MS * attempt;
            console.log(`[LLM] Retrying in ${delay}ms...`);
            await new Promise((r) => setTimeout(r, delay));
          }
        }
      }
      console.log(`[LLM] Model ${model} exhausted, trying next fallback...`);
    }

    console.error(`[LLM] All models exhausted.`);
    throw lastError ?? new Error("All LLM models failed");
  }
}

export class MockLLMClient implements LLMClient {
  private responses: Map<string, ClassifyResponse> = new Map();

  addResponse(keyword: string, response: ClassifyResponse): void {
    this.responses.set(keyword.toLowerCase(), response);
  }

  async classify(
    _systemPrompt: string,
    userMessage: string,
    _tool: Anthropic.Tool,
  ): Promise<ClassifyResponse> {
    const lower = userMessage.toLowerCase();

    // Longer keywords first so "foo [reclassify]" beats "foo"
    const sorted = [...this.responses.entries()].sort((a, b) => b[0].length - a[0].length);
    for (const [keyword, response] of sorted) {
      if (lower.includes(keyword)) {
        return response;
      }
    }

    return {
      category: "unknown",
      confidence: 0.3,
      urgency: "routine",
      ambiguity_flag: true,
    };
  }
}

export function createScenarioMock(): MockLLMClient {
  const mock = new MockLLMClient();

  // Each entry maps a keyword → classification for the 5 demo scenarios.
  // Longer keywords are checked first so "...AC turns on [reclassify]" beats "...AC".
  mock.addResponse("kitchen sink is leaking",
    { category: "plumbing", confidence: 0.95, subcategory: "pipe_leak", urgency: "urgent", ambiguity_flag: false });
  mock.addResponse("lights keep flickering when the ac",
    { category: "electrical", confidence: 0.72, subcategory: "circuit_interaction", urgency: "routine", ambiguity_flag: false });
  mock.addResponse("previous classification was rejected",
    { category: "hvac", confidence: 0.85, subcategory: "electrical_interaction", urgency: "routine", ambiguity_flag: false });
  mock.addResponse("i need a plumber tomorrow",
    { category: "plumbing", confidence: 0.92, subcategory: "general_plumbing", urgency: "urgent", ambiguity_flag: false });
  mock.addResponse("water damage in my ceiling",
    { category: "unknown", confidence: 0.25, urgency: "emergency", ambiguity_flag: true });
  mock.addResponse("weird smell near my water heater",
    { category: "plumbing", confidence: 0.55, subcategory: "gas_line", urgency: "urgent", ambiguity_flag: true });
  mock.addResponse("sulfur",
    { category: "plumbing", confidence: 0.9, subcategory: "gas_line", urgency: "urgent", ambiguity_flag: false });

  // Broad keyword fallbacks so arbitrary inputs don't all escalate
  const plumbingWords = ["leak", "pipe", "drain", "faucet", "toilet", "water heater", "plumb", "clog", "sewer", "sink"];
  const electricalWords = ["outlet", "wire", "circuit", "breaker", "light", "switch", "electric", "power", "voltage", "spark"];
  const hvacWords = ["heat", "cool", "furnace", "thermostat", "ac ", "a/c", "hvac", "duct", "vent", "air condition", "refrigerant"];
  const maintenanceWords = ["paint", "door", "window", "drywall", "handyman", "repair", "fix", "broken", "squeak", "carpet"];

  for (const w of plumbingWords)
    mock.addResponse(w, { category: "plumbing", confidence: 0.85, urgency: "routine", ambiguity_flag: false });
  for (const w of electricalWords)
    mock.addResponse(w, { category: "electrical", confidence: 0.85, urgency: "routine", ambiguity_flag: false });
  for (const w of hvacWords)
    mock.addResponse(w, { category: "hvac", confidence: 0.85, urgency: "routine", ambiguity_flag: false });
  for (const w of maintenanceWords)
    mock.addResponse(w, { category: "general_maintenance", confidence: 0.8, urgency: "routine", ambiguity_flag: false });

  // Emergency keywords boost urgency
  mock.addResponse("flood", { category: "plumbing", confidence: 0.95, urgency: "emergency", ambiguity_flag: false });
  mock.addResponse("gas leak", { category: "plumbing", confidence: 0.95, subcategory: "gas_line", urgency: "emergency", ambiguity_flag: false });
  mock.addResponse("no power", { category: "electrical", confidence: 0.9, urgency: "emergency", ambiguity_flag: false });
  mock.addResponse("fire", { category: "electrical", confidence: 0.9, urgency: "emergency", ambiguity_flag: true });
  mock.addResponse("no heat", { category: "hvac", confidence: 0.9, urgency: "urgent", ambiguity_flag: false });

  // Explicit unknown/multi-trade triggers
  mock.addResponse("mold", { category: "unknown", confidence: 0.3, urgency: "urgent", ambiguity_flag: true });
  mock.addResponse("smell",
    { category: "plumbing", confidence: 0.55, subcategory: "gas_line", urgency: "urgent", ambiguity_flag: true });

  mock.addResponse("sulfur",
    { category: "plumbing", confidence: 0.9, subcategory: "gas_line", urgency: "urgent", ambiguity_flag: false });

  return mock;
}
