import { useState, useEffect, useRef } from "react";
import ChatPanel, { type ChatPanelHandle } from "./components/ChatPanel";
import HandoffVisualizer from "./components/HandoffVisualizer";
import ScenarioPanel from "./components/ScenarioPanel";
import OperatorPanel from "./components/OperatorPanel";
import { isTerminal, type JobData } from "./types";

type View = "customer" | "operator";

const STATUS_MAP: Record<string, { label: string; color: string }> = {
  intake:                    { label: "Receiving request",     color: "bg-gray-400" },
  classifying:               { label: "Analyzing problem",    color: "bg-blue-500" },
  confirming_classification: { label: "Needs clarification",  color: "bg-amber-500" },
  routing:                   { label: "Finding provider",     color: "bg-indigo-500" },
  reclassifying:             { label: "Re-analyzing",         color: "bg-orange-500" },
  awaiting_availability:     { label: "Checking availability",color: "bg-purple-500" },
  presenting_options:        { label: "Ready to book",        color: "bg-emerald-500" },
  booking:                   { label: "Confirming booking",   color: "bg-emerald-500" },
  booked:                    { label: "Booked",               color: "bg-green-600" },
  escalating:                { label: "Connecting specialist", color: "bg-red-500" },
  escalated:                 { label: "Escalated",            color: "bg-red-600" },
  failed:                    { label: "Failed",               color: "bg-red-700" },
};

export default function App() {
  const chatRef = useRef<ChatPanelHandle>(null);
  const [view, setView] = useState<View>("customer");
  const [job, setJob] = useState<JobData | null>(null);
  const [apiMode, setApiMode] = useState<string | null>(null);
  const [scenarioRunning, setScenarioRunning] = useState(false);
  const [chatKey, setChatKey] = useState(0);

  useEffect(() => {
    fetch("/api/info").then(r => r.json()).then(d => setApiMode(d.mode)).catch(() => {});
  }, []);

  const status = job ? STATUS_MAP[job.current_state] : null;
  const terminal = job ? isTerminal(job.current_state) : false;

  function reset() {
    setJob(null);
    setChatKey(k => k + 1);
  }

  function downloadTranscript() {
    if (!job) return;
    fetch(`/jobs/${job.job_id}/transcript`)
      .then(r => r.json())
      .then(data => {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
        a.download = `transcript-${job.job_id.slice(0, 8)}.json`;
        a.click();
      });
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-slate-100">
      <header className="bg-white border-b border-slate-200 shadow-sm">
        <div className="max-w-7xl mx-auto px-6 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center shadow-sm">
              <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
              </svg>
            </div>
            <div>
              <h1 className="text-lg font-semibold text-slate-900 leading-tight">Agent Marketplace</h1>
              <p className="text-xs text-slate-500">Home service routing & scheduling</p>
            </div>
            {apiMode && (
              <span className={`ml-2 text-[10px] font-medium px-2 py-0.5 rounded-full ${
                apiMode === "mock"
                  ? "bg-amber-100 text-amber-700 border border-amber-200"
                  : "bg-emerald-100 text-emerald-700 border border-emerald-200"
              }`}>
                {apiMode === "mock" ? "Mock LLM" : "Live LLM"}
              </span>
            )}
          </div>

          <div className="flex items-center gap-3">
            {/* View toggle */}
            <div className="flex bg-slate-100 rounded-lg p-0.5">
              <button
                onClick={() => setView("customer")}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all ${
                  view === "customer" ? "bg-white shadow-sm text-slate-800" : "text-slate-500 hover:text-slate-700"
                }`}
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                </svg>
                Customer
              </button>
              <button
                onClick={() => setView("operator")}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-all ${
                  view === "operator" ? "bg-white shadow-sm text-slate-800" : "text-slate-500 hover:text-slate-700"
                }`}
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18.364 5.636a9 9 0 11-12.728 0M12 9v4m0 4h.01" />
                </svg>
                Operator
              </button>
            </div>

            {view === "customer" && status && (
              <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-full px-3 py-1.5 animate-fade-in">
                <div className={`w-2 h-2 rounded-full ${status.color} ${!terminal ? "animate-pulse-dot" : ""}`} />
                <span className="text-xs font-medium text-slate-600">{status.label}</span>
              </div>
            )}
            {view === "customer" && job && job.transitions.length > 0 && (
              <button onClick={downloadTranscript} title="Download transcript JSON"
                className="p-2 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 transition-colors">
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 10v6m0 0l-3-3m3 3l3-3m2 8H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                </svg>
              </button>
            )}
            {view === "customer" && job && (
              <button onClick={reset}
                className="flex items-center gap-1.5 text-xs font-medium text-slate-500 hover:text-slate-700 bg-slate-100 hover:bg-slate-200 px-3 py-1.5 rounded-lg transition-colors">
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                </svg>
                New
              </button>
            )}
          </div>
        </div>
      </header>

      {view === "customer" ? (
        <>
          <ScenarioPanel onJobUpdate={setJob} onReset={reset} running={scenarioRunning}
            setRunning={setScenarioRunning} chatKey={chatKey} setChatKey={setChatKey} chatRef={chatRef} />
          <div className="max-w-7xl mx-auto px-4 py-4 flex gap-6">
            <div className="flex-1 min-w-0">
              <ChatPanel ref={chatRef} key={chatKey} job={job} onJobUpdate={setJob} autoPlay={scenarioRunning} />
            </div>
            <div className="w-80 shrink-0 hidden lg:block">
              <HandoffVisualizer job={job} />
            </div>
          </div>
        </>
      ) : (
        <OperatorPanel />
      )}
    </div>
  );
}
