interface Transition {
  from: string;
  to: string;
  trigger: string;
  agent: string;
  timestamp: string;
  detail?: string;
}

interface JobData {
  job_id: string;
  current_state: string;
  transitions: Transition[];
  customer_update?: {
    status: string;
    message: string;
    action_required?: string;
  };
}

interface Props {
  job: JobData | null;
}

const STATE_STYLES: Record<string, { bg: string; text: string; dot: string; icon: string }> = {
  intake:                   { bg: "bg-slate-100",   text: "text-slate-700",   dot: "bg-slate-400",   icon: "inbox" },
  classifying:              { bg: "bg-blue-50",     text: "text-blue-700",    dot: "bg-blue-500",    icon: "search" },
  confirming_classification:{ bg: "bg-amber-50",    text: "text-amber-700",   dot: "bg-amber-500",   icon: "help" },
  routing:                  { bg: "bg-indigo-50",   text: "text-indigo-700",  dot: "bg-indigo-500",  icon: "route" },
  reclassifying:            { bg: "bg-orange-50",   text: "text-orange-700",  dot: "bg-orange-500",  icon: "refresh" },
  awaiting_availability:    { bg: "bg-purple-50",   text: "text-purple-700",  dot: "bg-purple-500",  icon: "clock" },
  presenting_options:       { bg: "bg-emerald-50",  text: "text-emerald-700", dot: "bg-emerald-500", icon: "list" },
  booking:                  { bg: "bg-emerald-50",  text: "text-emerald-700", dot: "bg-emerald-500", icon: "check" },
  booked:                   { bg: "bg-green-100",   text: "text-green-800",   dot: "bg-green-600",   icon: "check-circle" },
  escalating:               { bg: "bg-red-50",      text: "text-red-700",     dot: "bg-red-500",     icon: "alert" },
  escalated:                { bg: "bg-red-100",     text: "text-red-800",     dot: "bg-red-600",     icon: "phone" },
  failed:                   { bg: "bg-red-100",     text: "text-red-800",     dot: "bg-red-700",     icon: "x" },
};

function StateIcon({ icon, className }: { icon: string; className?: string }) {
  const cls = className ?? "w-3 h-3";
  switch (icon) {
    case "inbox":
      return <svg className={cls} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4" /></svg>;
    case "search":
      return <svg className={cls} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" /></svg>;
    case "help":
      return <svg className={cls} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>;
    case "route":
      return <svg className={cls} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" /></svg>;
    case "refresh":
      return <svg className={cls} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" /></svg>;
    case "clock":
      return <svg className={cls} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>;
    case "list":
      return <svg className={cls} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2" /></svg>;
    case "check":
      return <svg className={cls} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" /></svg>;
    case "check-circle":
      return <svg className={cls} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>;
    case "alert":
      return <svg className={cls} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>;
    case "phone":
      return <svg className={cls} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" /></svg>;
    case "x":
      return <svg className={cls} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2m7-2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>;
    default:
      return <svg className={cls} fill="none" stroke="currentColor" viewBox="0 0 24 24"><circle cx="12" cy="12" r="3" /></svg>;
  }
}

const AGENT_ICONS: Record<string, string> = {
  coordinator: "route",
  "human-escalation": "phone",
};

function agentIcon(agentId: string): string {
  if (AGENT_ICONS[agentId]) return AGENT_ICONS[agentId]!;
  if (agentId.includes("plumb")) return "droplet";
  if (agentId.includes("electric")) return "zap";
  if (agentId.includes("hvac")) return "wind";
  return "wrench";
}

function AgentIcon({ agentId, className }: { agentId: string; className?: string }) {
  const cls = className ?? "w-3 h-3";
  const icon = agentIcon(agentId);
  switch (icon) {
    case "droplet":
      return <svg className={cls} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 21c-4-4-8-7.5-8-11a8 8 0 1116 0c0 3.5-4 7-8 11z" /></svg>;
    case "zap":
      return <svg className={cls} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" /></svg>;
    case "wind":
      return <svg className={cls} fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9.59 4.59A2 2 0 1111 8H2m10.59 11.41A2 2 0 1014 16H2m15.73-8.27A2.5 2.5 0 1119.5 12H2" /></svg>;
    default:
      return <StateIcon icon={icon} className={cls} />;
  }
}

function stateLabel(state: string): string {
  return state.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", second: "2-digit" });
}

function agentLabel(agentId: string): string {
  if (agentId === "coordinator") return "Coordinator";
  if (agentId === "human-escalation") return "Human Agent";
  return agentId.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export default function HandoffVisualizer({ job }: Props) {
  if (!job) {
    return (
      <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-5">
        <h2 className="font-semibold text-slate-700 text-sm mb-3">Handoff Flow</h2>
        <div className="flex flex-col items-center py-8 text-center">
          <div className="w-10 h-10 rounded-full bg-slate-100 flex items-center justify-center mb-3">
            <svg className="w-5 h-5 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
            </svg>
          </div>
          <p className="text-xs text-slate-400">Agent routing decisions will appear here</p>
        </div>
      </div>
    );
  }

  const currentStyle = STATE_STYLES[job.current_state] ?? STATE_STYLES.intake!;
  const isTerminal = job.current_state === "booked" || job.current_state === "escalated" || job.current_state === "failed";

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-5 space-y-5">
      <h2 className="font-semibold text-slate-700 text-sm">Handoff Flow</h2>

      {/* Current state card */}
      <div className={`rounded-xl p-4 ${currentStyle.bg} border border-black/5`}>
        <div className="flex items-center gap-2.5">
          <div className={`w-8 h-8 rounded-lg ${currentStyle.dot} bg-opacity-20 flex items-center justify-center`}>
            <StateIcon icon={currentStyle.icon} className={`w-4 h-4 ${currentStyle.text}`} />
          </div>
          <div>
            <div className={`text-sm font-semibold ${currentStyle.text}`}>
              {stateLabel(job.current_state)}
            </div>
            {job.customer_update && (
              <div className={`text-xs ${currentStyle.text} opacity-70`}>
                {job.customer_update.message}
              </div>
            )}
          </div>
          {!isTerminal && (
            <div className={`ml-auto w-2 h-2 rounded-full ${currentStyle.dot} animate-pulse-dot`} />
          )}
        </div>
      </div>

      {/* Job ID */}
      <div className="flex items-center justify-between text-xs text-slate-400">
        <span>Job <span className="font-mono">{job.job_id.slice(0, 8)}</span></span>
        <span>{job.transitions.length} transition{job.transitions.length !== 1 ? "s" : ""}</span>
      </div>

      {/* Timeline */}
      {job.transitions.length > 0 && (
        <div className="space-y-0">
          <div className="text-[10px] font-medium text-slate-400 uppercase tracking-wider mb-3">Transition Log</div>
          {job.transitions.map((t, i) => {
            const toStyle = STATE_STYLES[t.to] ?? STATE_STYLES.intake!;
            const isLast = i === job.transitions.length - 1;

            return (
              <div key={i} className="flex gap-3 animate-fade-in" style={{ animationDelay: `${i * 60}ms` }}>
                {/* Timeline column */}
                <div className="flex flex-col items-center w-5 shrink-0">
                  <div className={`w-3 h-3 rounded-full border-2 mt-1 ${
                    isLast
                      ? `${toStyle.dot} border-transparent`
                      : "bg-white border-slate-300"
                  }`} />
                  {!isLast && (
                    <div className="w-px flex-1 bg-slate-200 min-h-[32px]" />
                  )}
                </div>

                {/* Content */}
                <div className="pb-4 min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium ${toStyle.bg} ${toStyle.text}`}>
                      <StateIcon icon={toStyle.icon} className="w-2.5 h-2.5" />
                      {stateLabel(t.to)}
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5 mt-1 text-[10px] text-slate-400">
                    <AgentIcon agentId={t.agent} className="w-2.5 h-2.5" />
                    <span>{agentLabel(t.agent)}</span>
                    <span className="text-slate-300">|</span>
                    <span>{formatTime(t.timestamp)}</span>
                  </div>

                  {t.detail && (
                    <p className="text-[10px] text-slate-500 mt-0.5 leading-snug">{t.detail}</p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
