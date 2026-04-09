import { useState, useRef, useEffect, useImperativeHandle, forwardRef } from "react";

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

interface TimeSlot {
  start: string;
  end: string;
  technician?: string;
}

interface ChatMessage {
  role: "user" | "system";
  text: string;
  timestamp: string;
  slots?: TimeSlot[];
  costRange?: [number, number];
  booking?: { confirmation_id: string; technician: string; estimated_cost_range: number[] };
  ticketId?: string;
  actionRequired?: string;
  processingMs?: number;
}

export interface ChatPanelHandle {
  submitInput: (text: string) => void;
  bookFirstSlot: () => void;
  addMessage: (role: "user" | "system", text: string, extra?: Partial<ChatMessage>) => void;
}

interface Props {
  job: JobData | null;
  onJobUpdate: (job: JobData) => void;
  autoPlay?: boolean;
}

const EXAMPLE_PROMPTS = [
  { text: "My kitchen sink is leaking", icon: "droplet" },
  { text: "Lights flicker when AC turns on", icon: "zap" },
  { text: "Weird smell near water heater", icon: "wind" },
  { text: "Water damage in ceiling with mold", icon: "alert" },
];

function formatTimeRange(start: string, end: string): string {
  const s = new Date(start);
  const e = new Date(end);
  const date = s.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
  const startTime = s.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  const endTime = e.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  return `${date}, ${startTime} - ${endTime}`;
}

function formatTimestamp(iso: string): string {
  return new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}


function PromptIcon({ type }: { type: string }) {
  switch (type) {
    case "droplet":
      return (
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 21c-4-4-8-7.5-8-11a8 8 0 1116 0c0 3.5-4 7-8 11z" />
        </svg>
      );
    case "zap":
      return (
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" />
        </svg>
      );
    case "wind":
      return (
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9.59 4.59A2 2 0 1111 8H2m10.59 11.41A2 2 0 1014 16H2m15.73-8.27A2.5 2.5 0 1119.5 12H2" />
        </svg>
      );
    case "alert":
      return (
        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 9v2m0 4h.01M10.29 3.86l-8.6 14.86A1 1 0 002.56 20h18.88a1 1 0 00.87-1.28l-8.6-14.86a1 1 0 00-1.42 0z" />
        </svg>
      );
    default:
      return null;
  }
}

const ChatPanel = forwardRef<ChatPanelHandle, Props>(function ChatPanel({ job, onJobUpdate, autoPlay }, ref) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const lastSlotsRef = useRef<TimeSlot[]>([]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, job]);

  // Track latest slots for bookFirstSlot
  useEffect(() => {
    const latest = [...messages].reverse().find((m: ChatMessage) => m.slots && m.slots.length > 0);
    if (latest?.slots) lastSlotsRef.current = latest.slots;
  }, [messages]);

  useImperativeHandle(ref, () => ({
    submitInput(text: string) {
      setMessages(m => [...m, { role: "user", text, timestamp: new Date().toISOString() }]);
      if (!job) submitNewJob(text);
      else submitMessage(text);
    },
    bookFirstSlot() {
      const slot = lastSlotsRef.current[0];
      if (slot) bookSlot(slot);
    },
    addMessage(role: "user" | "system", text: string, extra?: Partial<ChatMessage>) {
      const msg: ChatMessage = { role, text, timestamp: new Date().toISOString(), ...extra };
      setMessages(m => [...m, msg]);
      if (msg.slots) lastSlotsRef.current = msg.slots;
    },
  }));

  async function bookSlot(slot: TimeSlot) {
    if (!job || loading) return;
    setLoading(true);

    setMessages((m) => [...m, {
      role: "user",
      text: `Book: ${formatTimeRange(slot.start, slot.end)}${slot.technician ? ` with ${slot.technician}` : ""}`,
      timestamp: new Date().toISOString(),
    }]);

    try {
      const res = await fetch(`/jobs/${job.job_id}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          intent: "book",
          data: {
            selected_slot: slot,
            customer_contact: { name: "Web User", phone: "555-0000" },
            problem_summary: job.customer_update?.message ?? "From web UI",
          },
        }),
      });
      const data = await res.json();
      const transcript = await fetch(`/jobs/${job.job_id}/transcript`).then((r) => r.json());

      onJobUpdate({
        job_id: job.job_id,
        current_state: transcript.current_state,
        transitions: transcript.transitions,
        customer_update: data.customer_update,
      });

      addSystemMessage(data.customer_update, data.response);
    } catch (err) {
      setMessages((m) => [...m, { role: "system", text: `Error: ${(err as Error).message}`, timestamp: new Date().toISOString() }]);
    }
    setLoading(false);
  }

  async function submitNewJob(text: string) {
    setLoading(true);
    try {
      const res = await fetch("/jobs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ input: text }),
      });
      const data = await res.json();
      const transcript = await fetch(`/jobs/${data.job_id}/transcript`).then((r) => r.json());

      onJobUpdate({
        job_id: data.job_id,
        current_state: transcript.current_state,
        transitions: transcript.transitions,
        customer_update: data.customer_update,
      });

      addSystemMessage(data.customer_update, data.response);
    } catch (err) {
      setMessages((m) => [...m, { role: "system", text: `Error: ${(err as Error).message}`, timestamp: new Date().toISOString() }]);
    }
    setLoading(false);
  }

  async function submitMessage(text: string) {
    if (!job) return;
    setLoading(true);
    try {
      const res = await fetch(`/jobs/${job.job_id}/messages`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ intent: "classify", data: { raw_input: text } }),
      });
      const data = await res.json();
      const transcript = await fetch(`/jobs/${job.job_id}/transcript`).then((r) => r.json());

      onJobUpdate({
        job_id: job.job_id,
        current_state: transcript.current_state,
        transitions: transcript.transitions,
        customer_update: data.customer_update,
      });

      addSystemMessage(data.customer_update, data.response);
    } catch (err) {
      setMessages((m) => [...m, { role: "system", text: `Error: ${(err as Error).message}`, timestamp: new Date().toISOString() }]);
    }
    setLoading(false);
  }

  function addSystemMessage(update: JobData["customer_update"], response: unknown) {
    const text = update?.message ?? "Processing...";
    const resp = response as Record<string, unknown>;
    const processingMs = (resp?.metadata as Record<string, unknown>)?.processing_time_ms as number | undefined;
    const msg: ChatMessage = { role: "system", text, timestamp: new Date().toISOString(), actionRequired: update?.action_required, processingMs };

    if (resp?.status === "success" && resp.payload && typeof resp.payload === "object") {
      const payload = resp.payload as Record<string, unknown>;

      if ("available" in payload && payload.available && Array.isArray(payload.slots)) {
        msg.slots = payload.slots as TimeSlot[];
        if (Array.isArray(payload.estimated_cost_range)) {
          msg.costRange = payload.estimated_cost_range as [number, number];
        }
      }

      if ("confirmation_id" in payload) {
        msg.booking = payload as ChatMessage["booking"];
      }

      if ("ticket_id" in payload) {
        msg.ticketId = (payload as { ticket_id: string }).ticket_id;
      }
    }

    setMessages((m) => [...m, msg]);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!input.trim() || loading) return;
    doSend(input.trim());
  }

  function doSend(text: string) {
    setMessages((m) => [...m, { role: "user", text, timestamp: new Date().toISOString() }]);
    setInput("");

    if (!job) {
      submitNewJob(text);
    } else {
      submitMessage(text);
    }
  }

  const isTerminal = job?.current_state === "booked" || job?.current_state === "escalated" || job?.current_state === "failed";

  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 flex flex-col h-[calc(100vh-140px)]">
      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-4 py-5 space-y-4">
        {/* Empty state */}
        {messages.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full text-center animate-fade-in">
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-blue-50 to-indigo-100 flex items-center justify-center mb-5">
              <svg className="w-8 h-8 text-blue-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z" />
              </svg>
            </div>
            <h2 className="text-lg font-medium text-slate-800 mb-1">What's the problem?</h2>
            <p className="text-sm text-slate-500 mb-6 max-w-sm">
              Describe your home issue and we'll match you with the right service provider.
            </p>
            <div className="grid grid-cols-2 gap-2 w-full max-w-md">
              {EXAMPLE_PROMPTS.map((prompt) => (
                <button
                  key={prompt.text}
                  onClick={() => doSend(prompt.text)}
                  disabled={loading}
                  className="flex items-center gap-2.5 text-left px-3.5 py-2.5 rounded-lg border border-slate-200 bg-slate-50 text-sm text-slate-700 hover:bg-white hover:border-slate-300 hover:shadow-sm transition-all disabled:opacity-50"
                >
                  <span className="text-slate-400 shrink-0">
                    <PromptIcon type={prompt.icon} />
                  </span>
                  <span className="leading-snug">{prompt.text}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Messages */}
        {messages.map((msg, i) => (
          <div key={i} className="animate-message-in" style={{ animationDelay: `${Math.min(i * 50, 200)}ms` }}>
            <div className={`flex gap-2.5 ${msg.role === "user" ? "justify-end" : "justify-start"}`}>
              {/* System avatar */}
              {msg.role === "system" && (
                <div className="w-7 h-7 rounded-full bg-gradient-to-br from-slate-100 to-slate-200 flex items-center justify-center shrink-0 mt-0.5">
                  <svg className="w-3.5 h-3.5 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
                  </svg>
                </div>
              )}

              <div className={`max-w-[75%] ${msg.role === "user" ? "" : ""}`}>
                <div
                  className={`rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                    msg.role === "user"
                      ? "bg-blue-600 text-white rounded-br-md"
                      : "bg-slate-100 text-slate-800 rounded-bl-md"
                  }`}
                >
                  {msg.text}

                  {/* Action hint */}
                  {msg.actionRequired && !msg.slots && (
                    <div className={`mt-2 text-xs ${msg.role === "user" ? "text-blue-200" : "text-slate-500"}`}>
                      {msg.actionRequired === "confirm_classification"
                        ? "Please provide more details to help us route your request."
                        : msg.actionRequired === "select_slot"
                        ? "Select a time slot below to book."
                        : ""}
                    </div>
                  )}

                  {/* Booking confirmation */}
                  {msg.booking && (
                    <div className="mt-3 p-3 bg-emerald-50 border border-emerald-200 rounded-lg">
                      <div className="flex items-center gap-2 text-emerald-800 font-medium text-sm">
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                        Booking Confirmed
                      </div>
                      <div className="mt-2 space-y-1">
                        <div className="flex justify-between text-xs text-emerald-700">
                          <span>Confirmation</span>
                          <span className="font-mono font-medium">{msg.booking.confirmation_id}</span>
                        </div>
                        <div className="flex justify-between text-xs text-emerald-700">
                          <span>Technician</span>
                          <span className="font-medium">{msg.booking.technician}</span>
                        </div>
                        {msg.booking.estimated_cost_range && (
                          <div className="flex justify-between text-xs text-emerald-700">
                            <span>Estimated cost</span>
                            <span className="font-medium">${msg.booking.estimated_cost_range[0]} - ${msg.booking.estimated_cost_range[1]}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Escalation ticket */}
                  {msg.ticketId && (
                    <div className="mt-3 p-3 bg-amber-50 border border-amber-200 rounded-lg">
                      <div className="flex items-center gap-2 text-amber-800 font-medium text-sm">
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M18.364 5.636a9 9 0 11-12.728 0M12 9v4m0 4h.01" />
                        </svg>
                        Escalated to Specialist
                      </div>
                      <p className="text-xs text-amber-700 mt-1">
                        Ticket <span className="font-mono font-medium">{msg.ticketId}</span> — a specialist will follow up shortly.
                      </p>
                    </div>
                  )}
                </div>

                {/* Timestamp + processing time */}
                <div className={`text-[10px] text-slate-400 mt-1 flex items-center gap-1.5 ${msg.role === "user" ? "justify-end" : "justify-start ml-0.5"}`}>
                  <span>{formatTimestamp(msg.timestamp)}</span>
                  {msg.processingMs != null && msg.processingMs > 0 && (
                    <span className="text-slate-300" title="Processing time">
                      {msg.processingMs < 1000 ? `${msg.processingMs}ms` : `${(msg.processingMs / 1000).toFixed(1)}s`}
                    </span>
                  )}
                </div>
              </div>

              {/* User avatar */}
              {msg.role === "user" && (
                <div className="w-7 h-7 rounded-full bg-blue-600 flex items-center justify-center shrink-0 mt-0.5">
                  <svg className="w-3.5 h-3.5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                  </svg>
                </div>
              )}
            </div>

            {/* Slot buttons */}
            {msg.slots && msg.slots.length > 0 && (
              <div className="ml-9 mt-2 animate-fade-in">
                {msg.costRange && (
                  <p className="text-xs text-slate-500 mb-2 flex items-center gap-1">
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    Estimated: ${msg.costRange[0]} - ${msg.costRange[1]}
                  </p>
                )}
                <div className="flex flex-col gap-2 max-w-sm">
                  {msg.slots.map((slot, si) => {
                    const canBook = job?.current_state === "presenting_options" && !loading;
                    return (
                      <button
                        key={si}
                        onClick={() => bookSlot(slot)}
                        disabled={!canBook}
                        className={`group text-left px-4 py-3 rounded-xl border-2 text-sm transition-all ${
                          canBook
                            ? "border-blue-200 bg-white hover:border-blue-400 hover:shadow-md hover:-translate-y-0.5 active:translate-y-0 text-slate-800 cursor-pointer"
                            : "border-slate-100 bg-slate-50 text-slate-400 cursor-not-allowed"
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <div>
                            <div className="font-medium">{formatTimeRange(slot.start, slot.end)}</div>
                            {slot.technician && (
                              <div className="text-xs text-slate-500 mt-0.5">with {slot.technician}</div>
                            )}
                          </div>
                          {canBook && (
                            <div className="text-blue-500 opacity-0 group-hover:opacity-100 transition-opacity">
                              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                              </svg>
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        ))}

        {/* Loading indicator */}
        {loading && (
          <div className="flex gap-2.5 animate-message-in">
            <div className="w-7 h-7 rounded-full bg-gradient-to-br from-slate-100 to-slate-200 flex items-center justify-center shrink-0">
              <svg className="w-3.5 h-3.5 text-slate-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4" />
              </svg>
            </div>
            <div className="bg-slate-100 rounded-2xl rounded-bl-md px-4 py-3">
              <div className="flex gap-1.5">
                <div className="w-2 h-2 rounded-full bg-slate-400 animate-bounce" style={{ animationDelay: "0ms" }} />
                <div className="w-2 h-2 rounded-full bg-slate-400 animate-bounce" style={{ animationDelay: "150ms" }} />
                <div className="w-2 h-2 rounded-full bg-slate-400 animate-bounce" style={{ animationDelay: "300ms" }} />
              </div>
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <form onSubmit={handleSubmit} className="border-t border-slate-200 p-4 flex gap-3 bg-slate-50/50 rounded-b-xl">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value)}
          placeholder={
            isTerminal ? "Refresh to start a new conversation"
              : job?.current_state === "presenting_options" ? "Pick a slot above, or type to ask a question"
              : job ? "Reply..."
              : "Describe your home problem..."
          }
          className="flex-1 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/40 focus:border-blue-400 disabled:bg-slate-100 disabled:text-slate-400 transition-shadow placeholder:text-slate-400"
          disabled={loading || isTerminal}
        />
        <button
          type="submit"
          disabled={loading || !input.trim() || isTerminal}
          className="bg-blue-600 text-white px-5 py-2.5 rounded-xl text-sm font-medium hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors shadow-sm hover:shadow"
        >
          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8" />
          </svg>
        </button>
      </form>
    </div>
  );
});

export default ChatPanel;
