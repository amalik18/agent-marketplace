import { createSetup, makeClassifyMsg, makeBookMsg, saveTranscript, printStep } from "./shared.js";
import type { ScenarioTranscript } from "./shared.js";
import type { AvailabilityResponse } from "../../src/protocols/handoff.js";

const INPUT = "My lights keep flickering when the AC turns on";

async function run() {
  console.log("=== Scenario 2: Wrong Category (Electrical → Decline → HVAC → Booked) ===");
  console.log(`Input: "${INPUT}"`);

  const { coordinator, stateStore } = createSetup();
  const transcript: ScenarioTranscript = {
    scenario: "wrong-category",
    description: "Initially classified as electrical → agent declines → reclassified as HVAC → booked",
    input: INPUT,
    steps: [],
    final_state: "",
    transitions: [],
  };

  // Step 1: Customer submits — gets classified, declined, reclassified, availability returned
  const msg = makeClassifyMsg(INPUT);
  printStep(1, "Customer submits request");
  const resp = await coordinator.handle(msg);
  printStep(2, "Coordinator response (after reclassification)", resp);

  const job = stateStore.getJob(msg.request_id)!;
  transcript.steps.push(
    { step: 1, action: "classify → decline → reclassify → availability", request: msg, response: resp, state: job.current_state },
  );

  // Step 2: Book HVAC slot
  const payload = resp.payload as AvailabilityResponse;
  const slot = payload.slots[0]!;
  const bookMsg = makeBookMsg(
    msg.request_id,
    slot,
    { name: "John Smith", phone: "555-5678" },
    INPUT,
    job.context_digest,
  );
  printStep(3, "Customer books HVAC slot", { slot });
  const bookResp = await coordinator.handle(bookMsg);
  printStep(4, "Booking confirmed", bookResp);

  const finalJob = stateStore.getJob(msg.request_id)!;
  transcript.steps.push(
    { step: 2, action: "book", request: bookMsg, response: bookResp, state: finalJob.current_state },
  );

  transcript.final_state = finalJob.current_state;
  transcript.transitions = finalJob.transitions;

  console.log(`\nFinal state: ${finalJob.current_state}`);
  console.log(`Transitions: ${finalJob.transitions.map((t) => `${t.from}→${t.to}`).join(", ")}`);

  saveTranscript(transcript);
}

run().catch(console.error);
