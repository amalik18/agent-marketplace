import Database from "better-sqlite3";
import { v4 as uuid } from "uuid";
import type {
  HandoffMessage,
  HandoffResponse,
  EscalationPayload,
} from "../protocols/handoff.js";
import { validateHandoffMessage } from "../protocols/schemas.js";
import type { Agent, Capability, HealthStatus } from "./agent.js";

export class HumanEscalationAgent implements Agent {
  readonly id = "human-escalation";
  readonly capabilities: Capability[] = [
    { intent: "escalate", categories: ["plumbing", "electrical", "hvac", "general_maintenance", "unknown"] },
  ];

  private db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
    this.initTable();
  }

  private initTable(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS human_queue (
        ticket_id TEXT PRIMARY KEY,
        request_id TEXT NOT NULL,
        reason TEXT NOT NULL,
        context_digest TEXT NOT NULL,
        customer_contact TEXT,
        status TEXT NOT NULL DEFAULT 'pending',
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )
    `);
  }

  async handle(message: HandoffMessage): Promise<HandoffResponse> {
    validateHandoffMessage(message);
    const start = Date.now();

    if (message.payload.intent !== "escalate") {
      return {
        request_id: message.request_id,
        source: this.id,
        status: "error",
        payload: { reason: "unsupported_intent", detail: `Human escalation only handles 'escalate' intent` },
        metadata: { processing_time_ms: Date.now() - start },
      };
    }

    const data = message.payload.data as EscalationPayload;
    const ticketId = `ESC-${uuid().slice(0, 8).toUpperCase()}`;
    const now = new Date().toISOString();

    this.db.prepare(`
      INSERT INTO human_queue (ticket_id, request_id, reason, context_digest, customer_contact, status, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 'pending', ?, ?)
    `).run(
      ticketId,
      message.request_id,
      data.reason,
      JSON.stringify(data.full_digest),
      data.customer_contact ? JSON.stringify(data.customer_contact) : null,
      now,
      now,
    );

    return {
      request_id: message.request_id,
      source: this.id,
      status: "success",
      payload: {
        ticket_id: ticketId,
        message: "Your request has been escalated to a specialist. You will be contacted shortly.",
      },
      metadata: { processing_time_ms: Date.now() - start },
    };
  }

  async healthCheck(): Promise<HealthStatus> {
    try {
      this.db.prepare("SELECT 1 FROM human_queue LIMIT 1").get();
      return "healthy";
    } catch {
      return "unhealthy";
    }
  }

  getQueue() {
    type Row = { ticket_id: string; request_id: string; reason: string; context_digest: string; status: string; created_at: string; updated_at: string };
    return this.db.prepare("SELECT * FROM human_queue ORDER BY created_at DESC").all() as Row[];
  }

  getTicket(ticketId: string) {
    type Row = { ticket_id: string; request_id: string; reason: string; context_digest: string; customer_contact: string | null; status: string; created_at: string; updated_at: string };
    return this.db.prepare("SELECT * FROM human_queue WHERE ticket_id = ?").get(ticketId) as Row | undefined;
  }

  resolveTicket(ticketId: string, resolution: string): boolean {
    const result = this.db.prepare(
      "UPDATE human_queue SET status = ?, updated_at = ? WHERE ticket_id = ? AND status = 'pending'"
    ).run(resolution, new Date().toISOString(), ticketId);
    return result.changes > 0;
  }
}
