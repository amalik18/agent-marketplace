import { createSetup, makeClassifyMsg, saveTranscript, printStep } from "./shared.js";
import type { ScenarioTranscript } from "./shared.js";

const INPUT = "I have water damage in my ceiling, mold smell, and the drywall is sagging";

async function run() {
  console.log("=== Scenario 4: Direct Escalation (Multi-Trade Emergency) ===");
  console.log(`Input: "${INPUT}"`);

  const { coordinator, stateStore } = createSetup();
  const transcript: ScenarioTranscript = {
    scenario: "escalation",
    description: "Multi-trade emergency → low confidence → direct escalation to human",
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
    { step: 1, action: "classify → escalate", request: msg, response: resp, state: finalJob.current_state },
  );

  transcript.final_state = finalJob.current_state;
  transcript.transitions = finalJob.transitions;

  console.log(`\nFinal state: ${finalJob.current_state}`);
  console.log(`Transitions: ${finalJob.transitions.map((t) => `${t.from}→${t.to}`).join(", ")}`);

  saveTranscript(transcript);
}

run().catch(console.error);
