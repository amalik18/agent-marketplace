export interface Transition {
  from: string;
  to: string;
  trigger: string;
  agent: string;
  timestamp: string;
  detail?: string;
}

export interface JobData {
  job_id: string;
  current_state: string;
  transitions: Transition[];
  customer_update?: {
    status: string;
    message: string;
    action_required?: string;
  };
}

export interface TimeSlot {
  start: string;
  end: string;
  technician?: string;
}

export type TerminalState = "booked" | "escalated" | "failed";

export function isTerminal(state: string): state is TerminalState {
  return state === "booked" || state === "escalated" || state === "failed";
}

export async function fetchJob(jobId: string): Promise<JobData> {
  const [transcript, update] = await Promise.all([
    fetch(`/jobs/${jobId}/transcript`).then((r) => r.json()),
    fetch(`/jobs/${jobId}`).then((r) => r.json()),
  ]);
  return {
    job_id: jobId,
    current_state: transcript.current_state,
    transitions: transcript.transitions,
    customer_update: update,
  };
}
