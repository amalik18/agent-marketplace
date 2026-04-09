import { v4 as uuid } from "uuid";
import { createSetup, makeClassifyMsg, makeBookMsg, saveTranscript, printStep } from "./shared.js";
import type { ScenarioTranscript } from "./shared.js";
import type { HandoffMessage, AvailabilityResponse } from "../../src/protocols/handoff.js";

const INPUT = "There's a weird smell near my water heater";
const CLARIFICATION = "sulfur";

async function run() {
  console.log("=== Scenario 5: Ambiguous → Clarification → Reclassify → Booked ===");
  console.log(`Input: "${INPUT}"`);

  const { coordinator, stateStore } = createSetup();
  const transcript: ScenarioTranscript = {
    scenario: "ambiguous",
    description: "Ambiguous request → clarification asked → customer clarifies → classified as plumbing → booked",
    input: INPUT,
    steps: [],
    final_state: "",
    transitions: [],
  };

  // Step 1: Submit ambiguous request
  const msg = makeClassifyMsg(INPUT);
  printStep(1, "Customer submits ambiguous request");
  const resp = await coordinator.handle(msg);
  printStep(2, "Coordinator asks for clarification", resp);

  const job = stateStore.getJob(msg.request_id)!;
  transcript.steps.push(
    { step: 1, action: "classify → ambiguous → ask clarification", request: msg, response: resp, state: job.current_state },
  );

  const update = coordinator.getCustomerUpdate(msg.request_id);
  console.log(`\nCustomer update: ${JSON.stringify(update, null, 2)}`);

  // Step 2: Customer clarifies "sulfur"
  printStep(3, `Customer clarifies: "${CLARIFICATION}"`);
  const clarifyMsg: HandoffMessage = {
    id: uuid(),
    request_id: msg.request_id,
    source: "customer",
    target: "coordinator",
    intent: "classify",
    payload: { intent: "classify", data: { raw_input: CLARIFICATION } },
    context_digest: job.context_digest,
    timestamp: new Date().toISOString(),
    attempt: 1,
  };
  const clarifyResp = await coordinator.handle(clarifyMsg);
  printStep(4, "Coordinator response (availability after clarification)", clarifyResp);

  const jobAfterClarify = stateStore.getJob(msg.request_id)!;
  transcript.steps.push(
    { step: 2, action: "clarify → reclassify → availability", request: clarifyMsg, response: clarifyResp, state: jobAfterClarify.current_state },
  );

  // Step 3: Book plumbing slot
  const payload = clarifyResp.payload as AvailabilityResponse;
  const slot = payload.slots[0]!;
  const bookMsg = makeBookMsg(
    msg.request_id,
    slot,
    { name: "Mike Brown", phone: "555-9012" },
    INPUT,
    jobAfterClarify.context_digest,
  );
  printStep(5, "Customer books plumbing slot", { slot });
  const bookResp = await coordinator.handle(bookMsg);
  printStep(6, "Booking confirmed", bookResp);

  const finalJob = stateStore.getJob(msg.request_id)!;
  transcript.steps.push(
    { step: 3, action: "book", request: bookMsg, response: bookResp, state: finalJob.current_state },
  );

  transcript.final_state = finalJob.current_state;
  transcript.transitions = finalJob.transitions;

  console.log(`\nFinal state: ${finalJob.current_state}`);
  console.log(`Transitions: ${finalJob.transitions.map((t) => `${t.from}→${t.to}`).join(", ")}`);

  saveTranscript(transcript);
}

run().catch(console.error);
