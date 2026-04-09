import { createSetup, makeClassifyMsg, makeBookMsg, saveTranscript, printStep } from "./shared.js";
import type { ScenarioTranscript } from "./shared.js";
import type { AvailabilityResponse } from "../../src/protocols/handoff.js";

const INPUT = "My kitchen sink is leaking and water is pooling under the cabinet";

async function run() {
  console.log("=== Scenario 1: Happy Path (Plumbing Leak → Booked) ===");
  console.log(`Input: "${INPUT}"`);

  const { coordinator, stateStore } = createSetup();
  const transcript: ScenarioTranscript = {
    scenario: "happy-path",
    description: "Clear plumbing request → classified → available → booked",
    input: INPUT,
    steps: [],
    final_state: "",
    transitions: [],
  };

  // Step 1: Customer submits request
  const msg = makeClassifyMsg(INPUT);
  printStep(1, "Customer submits request");
  const resp = await coordinator.handle(msg);
  printStep(2, "Coordinator response (availability)", resp);

  const job = stateStore.getJob(msg.request_id)!;
  transcript.steps.push(
    { step: 1, action: "classify", request: msg, response: resp, state: job.current_state },
  );

  // Step 2: Customer selects a slot and books
  const payload = resp.payload as AvailabilityResponse;
  const slot = payload.slots[0]!;
  const bookMsg = makeBookMsg(
    msg.request_id,
    slot,
    { name: "Jane Doe", phone: "555-1234" },
    INPUT,
    job.context_digest,
  );
  printStep(3, "Customer books slot", { slot });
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
