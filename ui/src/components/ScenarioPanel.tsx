import { useState, type RefObject } from "react";
import type { ChatPanelHandle } from "./ChatPanel";
import { fetchJob, type JobData } from "../types";

interface Props {
  onJobUpdate: (job: JobData | null) => void;
  onReset: () => void;
  running: boolean;
  setRunning: (r: boolean) => void;
  chatKey: number;
  setChatKey: (fn: (k: number) => number) => void;
  chatRef: RefObject<ChatPanelHandle | null>;
}

interface Scenario {
  id: string;
  label: string;
  description: string;
  color: string;
}

const SCENARIOS: Scenario[] = [
  { id: "happy-path",      label: "Happy Path",      description: "Plumbing leak → classified → available → booked", color: "emerald" },
  { id: "wrong-category",  label: "Wrong Category",  description: "Electrical → declined → reclassified HVAC → booked", color: "orange" },
  { id: "no-availability", label: "No Availability",  description: "Plumbing → no slots → escalated to human", color: "purple" },
  { id: "escalation",      label: "Escalation",       description: "Multi-trade emergency → direct escalation", color: "red" },
  { id: "ambiguous",       label: "Ambiguous",        description: "Ambiguous smell → clarification → plumbing → booked", color: "amber" },
];

const COLOR_MAP: Record<string, string> = {
  emerald: "bg-emerald-50 border-emerald-200 text-emerald-700 hover:bg-emerald-100",
  orange: "bg-orange-50 border-orange-200 text-orange-700 hover:bg-orange-100",
  purple: "bg-purple-50 border-purple-200 text-purple-700 hover:bg-purple-100",
  red: "bg-red-50 border-red-200 text-red-700 hover:bg-red-100",
  amber: "bg-amber-50 border-amber-200 text-amber-700 hover:bg-amber-100",
};

const COLOR_ACTIVE: Record<string, string> = {
  emerald: "bg-emerald-100 border-emerald-400 text-emerald-800 ring-2 ring-emerald-300",
  orange: "bg-orange-100 border-orange-400 text-orange-800 ring-2 ring-orange-300",
  purple: "bg-purple-100 border-purple-400 text-purple-800 ring-2 ring-purple-300",
  red: "bg-red-100 border-red-400 text-red-800 ring-2 ring-red-300",
  amber: "bg-amber-100 border-amber-400 text-amber-800 ring-2 ring-amber-300",
};

function delay(ms: number): Promise<void> {
  return new Promise(r => setTimeout(r, ms));
}

export default function ScenarioPanel({ onJobUpdate, onReset, running, setRunning, chatKey, setChatKey, chatRef }: Props) {
  const [activeScenario, setActiveScenario] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(true);

  async function runScenario(scenario: Scenario) {
    onJobUpdate(null);
    setChatKey(k => k + 1);
    await delay(150);

    setRunning(true);
    setActiveScenario(scenario.id);

    try {
      const res = await fetch(`/api/demo/${scenario.id}`, { method: "POST" });
      const data = await res.json();

      if (!res.ok) {
        console.error("Demo failed:", data);
        setRunning(false);
        return;
      }

      // Feed the results into the ChatPanel as messages
      const jobId = data.job_id as string;
      const steps = data.steps as Array<{ input: string; response: { status: string; payload: unknown }; state: string }>;

      for (const step of steps) {
        if (step.input.startsWith("[auto-book]")) {
          // Show the booking as a user action + system response
          chatRef.current?.addMessage("user", "Book first available slot");
          await delay(400);
        } else {
          chatRef.current?.addMessage("user", step.input);
          await delay(400);
        }

        // Add system response
        const resp = step.response;
        const payload = resp.payload as Record<string, unknown>;

        if ("ticket_id" in payload) {
          chatRef.current?.addMessage("system",
            "We're connecting you with a specialist who can help.",
            { ticketId: payload.ticket_id as string });
        } else if ("confirmation_id" in payload) {
          chatRef.current?.addMessage("system",
            "Your service has been booked!",
            { booking: payload as { confirmation_id: string; technician: string; estimated_cost_range: number[] } });
        } else if ("available" in payload && payload.available && Array.isArray(payload.slots)) {
          chatRef.current?.addMessage("system",
            "We found available time slots for you!",
            { slots: payload.slots as Array<{ start: string; end: string; technician?: string }>,
              costRange: payload.estimated_cost_range as [number, number] | undefined });
        } else if (payload.ambiguity_flag) {
          chatRef.current?.addMessage("system",
            "We need a bit more information to help you.",
            { actionRequired: "confirm_classification" });
        } else {
          chatRef.current?.addMessage("system", step.state === "escalated"
            ? "We're connecting you with a specialist who can help."
            : `Processing... (state: ${step.state})`);
        }
        await delay(600);
      }

      // Update handoff visualizer
      const jobData = await fetchJob(jobId);
      onJobUpdate(jobData);
    } catch (err) {
      console.error("Scenario error:", err);
    }

    setRunning(false);
  }

  return (
    <div className="bg-white/80 backdrop-blur-sm border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-6">
        <button onClick={() => setExpanded(!expanded)}
          className="w-full flex items-center justify-between py-2 text-xs text-slate-500 hover:text-slate-700 transition-colors">
          <div className="flex items-center gap-2">
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <span className="font-medium">Demo Scenarios</span>
            <span className="text-slate-400">— runs with mock LLM for deterministic results</span>
          </div>
          <svg className={`w-4 h-4 transition-transform ${expanded ? "rotate-180" : ""}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
          </svg>
        </button>

        {expanded && (
          <div className="pb-3 flex gap-2 overflow-x-auto animate-fade-in">
            {SCENARIOS.map(s => {
              const isActive = activeScenario === s.id && running;
              const colorClass = isActive ? COLOR_ACTIVE[s.color]! : COLOR_MAP[s.color]!;

              return (
                <button key={s.id} onClick={() => runScenario(s)} disabled={running} title={s.description}
                  className={`shrink-0 flex items-center gap-2 px-3 py-2 rounded-lg border text-xs font-medium transition-all disabled:opacity-60 disabled:cursor-wait ${colorClass}`}>
                  {isActive && (
                    <svg className="w-3 h-3 animate-spin" fill="none" viewBox="0 0 24 24">
                      <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                      <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v4a4 4 0 00-4 4H4z" />
                    </svg>
                  )}
                  <span>{s.label}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
