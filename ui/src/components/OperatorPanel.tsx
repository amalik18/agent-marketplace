import { useState, useEffect, useCallback } from "react";

type OperatorTab = "escalations" | "bookings";

interface Booking {
  job_id: string;
  original_request: string;
  category: string;
  urgency: string;
  agent: string;
  booked_at: string;
  classified_at: string;
  transitions: Array<{ from: string; to: string; trigger: string; agent: string; timestamp: string; detail?: string }>;
}

interface EscalationTicket {
  ticket_id: string;
  request_id: string;
  reason: string;
  context_digest: {
    original_request: string;
    classification: { category: string; confidence: number; urgency: string } | null;
    agents_contacted: string[];
    decline_reasons: Array<{ agent_id: string; reason: string; detail?: string }>;
    current_state: string;
  };
  status: string;
  created_at: string;
  updated_at: string;
}

const REASON_LABELS: Record<string, string> = {
  low_confidence: "Low confidence classification",
  multi_trade: "Multi-trade issue",
  no_available_agents: "No agents available",
  max_retries: "Max retries exceeded",
  customer_request: "Customer requested",
};

const URGENCY_COLORS: Record<string, string> = {
  emergency: "bg-red-100 text-red-800",
  urgent: "bg-amber-100 text-amber-800",
  routine: "bg-slate-100 text-slate-700",
};

function timeAgo(iso: string): string {
  const seconds = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return "just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  return `${Math.floor(seconds / 3600)}h ago`;
}

export default function OperatorPanel() {
  const [tab, setTab] = useState<OperatorTab>("escalations");
  const [tickets, setTickets] = useState<EscalationTicket[]>([]);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [resolving, setResolving] = useState<string | null>(null);

  const refresh = useCallback(() => {
    fetch("/api/escalations").then(r => r.json()).then(setTickets).catch(() => {});
    fetch("/api/bookings").then(r => r.json()).then(setBookings).catch(() => {});
  }, []);

  useEffect(() => {
    refresh();
    const id = setInterval(refresh, 3000);
    return () => clearInterval(id);
  }, [refresh]);

  async function resolve(ticketId: string, resolution: string) {
    setResolving(ticketId);
    await fetch(`/api/escalations/${ticketId}/resolve`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ resolution }),
    });
    refresh();
    setResolving(null);
  }

  const pending = tickets.filter(t => t.status === "pending");
  const resolved = tickets.filter(t => t.status !== "pending");

  return (
    <div className="max-w-4xl mx-auto px-4 py-6 space-y-6">
      {/* Stats bar */}
      <div className="flex gap-4">
        <button onClick={() => setTab("escalations")}
          className={`flex-1 rounded-xl border p-4 text-left transition-colors ${tab === "escalations" ? "border-red-200 bg-red-50" : "border-slate-200 bg-white hover:bg-slate-50"}`}>
          <div className={`text-2xl font-bold ${pending.length > 0 ? "text-red-600" : "text-slate-400"}`}>{pending.length}</div>
          <div className="text-xs text-slate-500 mt-1">Pending Escalations</div>
        </button>
        <button onClick={() => setTab("bookings")}
          className={`flex-1 rounded-xl border p-4 text-left transition-colors ${tab === "bookings" ? "border-blue-200 bg-blue-50" : "border-slate-200 bg-white hover:bg-slate-50"}`}>
          <div className="text-2xl font-bold text-blue-600">{bookings.length}</div>
          <div className="text-xs text-slate-500 mt-1">Booked Jobs</div>
        </button>
        <div className="flex-1 bg-white rounded-xl border border-slate-200 p-4">
          <div className="text-2xl font-bold text-slate-700">{tickets.length + bookings.length}</div>
          <div className="text-xs text-slate-500 mt-1">Total Processed</div>
        </div>
      </div>

      {/* Tab content */}
      {tab === "escalations" ? (
        <EscalationsTab
          pending={pending}
          resolved={resolved}
          expanded={expanded}
          setExpanded={setExpanded}
          resolve={resolve}
          resolving={resolving}
        />
      ) : (
        <BookingsTab bookings={bookings} expanded={expanded} setExpanded={setExpanded} />
      )}
    </div>
  );
}

const CATEGORY_ICONS: Record<string, string> = {
  plumbing: "Plumbing", electrical: "Electrical", hvac: "HVAC", general_maintenance: "Maintenance", unknown: "Unknown",
};

function EscalationsTab({ pending, resolved, expanded, setExpanded, resolve, resolving }: {
  pending: EscalationTicket[]; resolved: EscalationTicket[];
  expanded: string | null; setExpanded: (id: string | null) => void;
  resolve: (id: string, resolution: string) => void; resolving: string | null;
}) {
  return (
    <div className="space-y-4">
      {pending.length === 0 && (
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center">
          <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center mx-auto mb-3">
            <svg className="w-6 h-6 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M20 13V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7m16 0v5a2 2 0 01-2 2H6a2 2 0 01-2-2v-5m16 0h-2.586a1 1 0 00-.707.293l-2.414 2.414a1 1 0 01-.707.293h-3.172a1 1 0 01-.707-.293l-2.414-2.414A1 1 0 006.586 13H4" />
            </svg>
          </div>
          <p className="text-sm text-slate-500">No pending escalations</p>
          <p className="text-xs text-slate-400 mt-1">Run an escalation scenario to see tickets appear here</p>
        </div>
      )}

      {pending.map(ticket => (
        <TicketCard
          key={ticket.ticket_id}
          ticket={ticket}
          expanded={expanded === ticket.ticket_id}
          onToggle={() => setExpanded(expanded === ticket.ticket_id ? null : ticket.ticket_id)}
          onResolve={resolve}
          resolving={resolving === ticket.ticket_id}
        />
      ))}

      {resolved.length > 0 && (
        <div>
          <h3 className="text-xs font-medium text-slate-400 uppercase tracking-wider mb-3">Resolved</h3>
          <div className="space-y-2">
            {resolved.map(ticket => (
              <div key={ticket.ticket_id} className="bg-white rounded-xl border border-slate-200 p-4 opacity-60">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <svg className="w-4 h-4 text-emerald-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    <span className="font-mono text-xs text-slate-600">{ticket.ticket_id}</span>
                    <span className="text-xs text-slate-400">— {ticket.context_digest.original_request.slice(0, 50)}</span>
                  </div>
                  <span className="text-[10px] text-emerald-600 font-medium px-2 py-0.5 bg-emerald-50 rounded-full">{ticket.status}</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function BookingsTab({ bookings, expanded, setExpanded }: {
  bookings: Booking[]; expanded: string | null; setExpanded: (id: string | null) => void;
}) {
  if (bookings.length === 0) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-8 text-center">
        <div className="w-12 h-12 rounded-full bg-slate-100 flex items-center justify-center mx-auto mb-3">
          <svg className="w-6 h-6 text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
          </svg>
        </div>
        <p className="text-sm text-slate-500">No bookings yet</p>
        <p className="text-xs text-slate-400 mt-1">Complete a happy-path scenario to see bookings here</p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {bookings.map(b => {
        const isExpanded = expanded === b.job_id;
        return (
          <div key={b.job_id} className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden animate-fade-in">
            <button onClick={() => setExpanded(isExpanded ? null : b.job_id)}
              className="w-full text-left p-4 hover:bg-slate-50 transition-colors">
              <div className="flex items-start justify-between">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 mb-1">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-green-50 text-green-700 text-[10px] font-medium border border-green-200">
                      <svg className="w-2.5 h-2.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                      </svg>
                      BOOKED
                    </span>
                    <span className="font-mono text-xs text-slate-500">{b.job_id.slice(0, 8)}</span>
                    <span className="text-xs text-slate-400">{timeAgo(b.booked_at)}</span>
                  </div>
                  <p className="text-sm text-slate-800 font-medium truncate">{b.original_request}</p>
                  <div className="flex items-center gap-2 mt-1.5">
                    <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded ${URGENCY_COLORS[b.urgency] ?? URGENCY_COLORS.routine}`}>
                      {b.urgency}
                    </span>
                    <span className="text-[10px] text-blue-600 font-medium px-1.5 py-0.5 rounded bg-blue-50">
                      {CATEGORY_ICONS[b.category] ?? b.category}
                    </span>
                    <span className="text-[10px] text-slate-400">
                      Assigned to {b.agent}
                    </span>
                  </div>
                </div>
                <svg className={`w-4 h-4 text-slate-400 transition-transform shrink-0 ml-2 mt-1 ${isExpanded ? "rotate-180" : ""}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </div>
            </button>

            {isExpanded && (
              <div className="border-t border-slate-100 p-4 bg-slate-50 space-y-3 animate-fade-in">
                <div className="grid grid-cols-2 gap-4 text-xs">
                  <div>
                    <div className="text-slate-400 font-medium mb-1">Job Details</div>
                    <div className="space-y-0.5">
                      <div><span className="text-slate-500">Category:</span> <span className="text-slate-800 font-medium">{CATEGORY_ICONS[b.category] ?? b.category}</span></div>
                      <div><span className="text-slate-500">Agent:</span> <span className="text-slate-800 font-medium">{b.agent}</span></div>
                      <div><span className="text-slate-500">Urgency:</span> <span className="text-slate-800">{b.urgency}</span></div>
                    </div>
                  </div>
                  <div>
                    <div className="text-slate-400 font-medium mb-1">Timeline</div>
                    <div className="space-y-0.5">
                      <div><span className="text-slate-500">Classified:</span> <span className="text-slate-800">{new Date(b.classified_at).toLocaleTimeString()}</span></div>
                      <div><span className="text-slate-500">Booked:</span> <span className="text-slate-800">{new Date(b.booked_at).toLocaleTimeString()}</span></div>
                      <div><span className="text-slate-500">Steps:</span> <span className="text-slate-800">{b.transitions.length} transitions</span></div>
                    </div>
                  </div>
                </div>

                <div className="text-xs">
                  <div className="text-slate-400 font-medium mb-1">Customer Request</div>
                  <div className="bg-white rounded-lg border border-slate-200 p-3 text-slate-700">{b.original_request}</div>
                </div>

                <div className="text-xs">
                  <div className="text-slate-400 font-medium mb-2">Routing Flow</div>
                  <div className="flex flex-wrap gap-1">
                    {b.transitions.map((t, i) => (
                      <span key={i} className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px]">
                        {t.to.replace(/_/g, " ")}
                        {i < b.transitions.length - 1 && <span className="text-slate-300 ml-0.5">→</span>}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function TicketCard({ ticket, expanded, onToggle, onResolve, resolving }: {
  ticket: EscalationTicket;
  expanded: boolean;
  onToggle: () => void;
  onResolve: (id: string, resolution: string) => void;
  resolving: boolean;
}) {
  const digest = ticket.context_digest;
  const urgency = digest.classification?.urgency ?? "routine";

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden animate-fade-in">
      {/* Header — always visible */}
      <button onClick={onToggle} className="w-full text-left p-4 hover:bg-slate-50 transition-colors">
        <div className="flex items-start justify-between">
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-50 text-red-700 text-[10px] font-medium border border-red-200">
                <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse-dot" />
                PENDING
              </span>
              <span className="font-mono text-xs text-slate-500">{ticket.ticket_id}</span>
              <span className="text-xs text-slate-400">{timeAgo(ticket.created_at)}</span>
            </div>
            <p className="text-sm text-slate-800 font-medium truncate">{digest.original_request}</p>
            <div className="flex items-center gap-2 mt-1.5">
              <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded ${URGENCY_COLORS[urgency] ?? URGENCY_COLORS.routine}`}>
                {urgency}
              </span>
              <span className="text-[10px] text-slate-400">
                {REASON_LABELS[ticket.reason] ?? ticket.reason}
              </span>
              {digest.classification && (
                <span className="text-[10px] text-slate-400">
                  — classified as {digest.classification.category} ({Math.round(digest.classification.confidence * 100)}%)
                </span>
              )}
            </div>
          </div>
          <svg className={`w-4 h-4 text-slate-400 transition-transform shrink-0 ml-2 mt-1 ${expanded ? "rotate-180" : ""}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
          </svg>
        </div>
      </button>

      {/* Expanded detail */}
      {expanded && (
        <div className="border-t border-slate-100 p-4 bg-slate-50 space-y-4 animate-fade-in">
          {/* Context digest */}
          <div className="grid grid-cols-2 gap-4 text-xs">
            <div>
              <div className="text-slate-400 font-medium mb-1">Classification</div>
              {digest.classification ? (
                <div className="space-y-0.5">
                  <div><span className="text-slate-500">Category:</span> <span className="text-slate-800 font-medium">{digest.classification.category}</span></div>
                  <div><span className="text-slate-500">Confidence:</span> <span className="text-slate-800">{Math.round(digest.classification.confidence * 100)}%</span></div>
                  <div><span className="text-slate-500">Urgency:</span> <span className="text-slate-800">{digest.classification.urgency}</span></div>
                </div>
              ) : (
                <span className="text-slate-400 italic">Not classified</span>
              )}
            </div>
            <div>
              <div className="text-slate-400 font-medium mb-1">Routing History</div>
              {digest.agents_contacted.length > 0 ? (
                <div className="space-y-0.5">
                  {digest.agents_contacted.map((a, i) => (
                    <div key={i} className="text-slate-700">{a}</div>
                  ))}
                </div>
              ) : (
                <span className="text-slate-400 italic">No agents contacted</span>
              )}
            </div>
          </div>

          {/* Decline reasons */}
          {digest.decline_reasons.length > 0 && (
            <div className="text-xs">
              <div className="text-slate-400 font-medium mb-1">Decline History</div>
              {digest.decline_reasons.map((d, i) => (
                <div key={i} className="text-slate-600">
                  <span className="font-medium">{d.agent_id}</span>: {d.reason}{d.detail ? ` — ${d.detail}` : ""}
                </div>
              ))}
            </div>
          )}

          {/* Full request */}
          <div className="text-xs">
            <div className="text-slate-400 font-medium mb-1">Customer Request</div>
            <div className="bg-white rounded-lg border border-slate-200 p-3 text-slate-700">{digest.original_request}</div>
          </div>

          {/* Resolve actions */}
          <div className="flex gap-2 pt-1">
            <button
              onClick={() => onResolve(ticket.ticket_id, "resolved")}
              disabled={resolving}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 text-white text-xs font-medium rounded-lg hover:bg-emerald-700 disabled:opacity-50 transition-colors"
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
              </svg>
              Resolve
            </button>
            <button
              onClick={() => onResolve(ticket.ticket_id, "dispatched")}
              disabled={resolving}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-blue-600 text-white text-xs font-medium rounded-lg hover:bg-blue-700 disabled:opacity-50 transition-colors"
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
              </svg>
              Dispatch Technician
            </button>
            <button
              onClick={() => onResolve(ticket.ticket_id, "callback_scheduled")}
              disabled={resolving}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-white text-slate-700 text-xs font-medium rounded-lg border border-slate-300 hover:bg-slate-50 disabled:opacity-50 transition-colors"
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
              </svg>
              Schedule Callback
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
