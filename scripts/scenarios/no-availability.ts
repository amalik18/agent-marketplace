import { createSetup, makeClassifyMsg, saveTranscript, printStep } from "./shared.js";
import type { ScenarioTranscript } from "./shared.js";
import type { BusinessConfig } from "../../src/config/seed-businesses.js";

const INPUT = "I need a plumber tomorrow morning";

async function run() {
  console.log("=== Scenario 3: No Availability → Escalation ===");
  console.log(`Input: "${INPUT}"`);

  // Create a plumber with no available slots
  const noSlotsPlumber: BusinessConfig = {
    id: "plumber-joe",
    name: "Joe's Plumbing",
    categories: ["plumbing"],
    slots: [], // No availability
    pricing: { plumbing: [150, 400] } as BusinessConfig["pricing"],
    hours: { days: [1, 2, 3, 4, 5], open: "08:00", close: "18:00" },
  };

  const { coordinator, stateStore } = createSetup([noSlotsPlumber]);
  const transcript: ScenarioTranscript = {
    scenario: "no-availability",
    description: "Plumbing request → no slots available → no fallback → escalated to human",
    input: INPUT,
    steps: [],
    final_state: "",
    transitions: [],
  };

  const msg = makeClassifyMsg(INPUT);
  printStep(1, "Customer submits request");
  const resp = await coordinator.handle(msg);
  printStep(2, "Coordinator response (escalation)", resp);

  const finalJob = stateStore.getJob(msg.request_id)!;
  transcript.steps.push(
    { step: 1, action: "classify → unavailable → escalate", request: msg, response: resp, state: finalJob.current_state },
  );

  transcript.final_state = finalJob.current_state;
  transcript.transitions = finalJob.transitions;

  console.log(`\nFinal state: ${finalJob.current_state}`);
  console.log(`Transitions: ${finalJob.transitions.map((t) => `${t.from}→${t.to}`).join(", ")}`);

  saveTranscript(transcript);
}

run().catch(console.error);
