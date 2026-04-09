import Database from "better-sqlite3";
import type { ContextDigest } from "../protocols/handoff.js";
import type { State, StateTransition } from "./transitions.js";
import { isValidTransition } from "./transitions.js";

export interface JobState {
  job_id: string;
  current_state: State;
  transitions: StateTransition[];
  context_digest: ContextDigest;
  created_at: string;
  updated_at: string;
}

export interface StateStore {
  createJob(jobId: string, digest: ContextDigest): JobState;
  getJob(jobId: string): JobState | null;
  transition(jobId: string, to: State, trigger: StateTransition["trigger"], agent: string, detail?: string): JobState;
  getTransitions(jobId: string): StateTransition[];
}

export class SQLiteStateStore implements StateStore {
  private db: Database.Database;

  constructor(db: Database.Database) {
    this.db = db;
    this.initTables();
  }

  private initTables(): void {
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS jobs (
        job_id TEXT PRIMARY KEY,
        current_state TEXT NOT NULL,
        context_digest TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      )
    `);
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS transitions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        job_id TEXT NOT NULL REFERENCES jobs(job_id),
        from_state TEXT NOT NULL,
        to_state TEXT NOT NULL,
        trigger TEXT NOT NULL,
        agent_id TEXT NOT NULL,
        timestamp TEXT NOT NULL,
        detail TEXT
      )
    `);
  }

  createJob(jobId: string, digest: ContextDigest): JobState {
    const now = new Date().toISOString();
    const state: State = "intake";

    this.db.prepare(
      "INSERT INTO jobs (job_id, current_state, context_digest, created_at, updated_at) VALUES (?, ?, ?, ?, ?)",
    ).run(jobId, state, JSON.stringify(digest), now, now);

    return {
      job_id: jobId,
      current_state: state,
      transitions: [],
      context_digest: digest,
      created_at: now,
      updated_at: now,
    };
  }

  getJob(jobId: string): JobState | null {
    type JobRow = { job_id: string; current_state: string; context_digest: string; created_at: string; updated_at: string };
    const row = this.db.prepare("SELECT * FROM jobs WHERE job_id = ?").get(jobId) as JobRow | undefined;

    if (!row) return null;

    const transitions = this.getTransitions(jobId);
    return {
      job_id: row.job_id,
      current_state: row.current_state as State,
      transitions,
      context_digest: JSON.parse(row.context_digest) as ContextDigest,
      created_at: row.created_at,
      updated_at: row.updated_at,
    };
  }

  transition(
    jobId: string,
    to: State,
    trigger: StateTransition["trigger"],
    agent: string,
    detail?: string,
  ): JobState {
    return this.db.transaction(() => {
      const job = this.getJob(jobId);
      if (!job) throw new Error(`Job ${jobId} not found`);

      if (!isValidTransition(job.current_state, to)) {
        throw new Error(
          `Invalid transition: ${job.current_state} → ${to} (trigger: ${trigger})`,
        );
      }

      const now = new Date().toISOString();

      console.log(`[State] ${job.current_state} → ${to} (trigger: ${trigger}, agent: ${agent}${detail ? `, detail: ${detail}` : ""})`);

      // Persist transition before updating state — transition log is source of truth
      this.db.prepare(
        "INSERT INTO transitions (job_id, from_state, to_state, trigger, agent_id, timestamp, detail) VALUES (?, ?, ?, ?, ?, ?, ?)",
      ).run(jobId, job.current_state, to, trigger, agent, now, detail ?? null);

      this.db.prepare(
        "UPDATE jobs SET current_state = ?, updated_at = ? WHERE job_id = ?",
      ).run(to, now, jobId);

      return this.getJob(jobId)!;
    })();
  }

  updateDigest(jobId: string, digest: ContextDigest): void {
    this.db.prepare(
      "UPDATE jobs SET context_digest = ?, updated_at = ? WHERE job_id = ?",
    ).run(JSON.stringify(digest), new Date().toISOString(), jobId);
  }

  getJobsByState(...states: State[]): JobState[] {
    const placeholders = states.map(() => "?").join(",");
    type JobRow = { job_id: string; current_state: string; context_digest: string; created_at: string; updated_at: string };
    const rows = this.db.prepare(
      `SELECT * FROM jobs WHERE current_state IN (${placeholders}) ORDER BY updated_at DESC`
    ).all(...states) as JobRow[];
    return rows.map(row => ({
      job_id: row.job_id,
      current_state: row.current_state as State,
      transitions: this.getTransitions(row.job_id),
      context_digest: JSON.parse(row.context_digest) as ContextDigest,
      created_at: row.created_at,
      updated_at: row.updated_at,
    }));
  }

  getTransitions(jobId: string): StateTransition[] {
    type TransitionRow = { from_state: string; to_state: string; trigger: string; agent_id: string; timestamp: string; detail: string | null };
    const rows = this.db.prepare(
      "SELECT from_state, to_state, trigger, agent_id, timestamp, detail FROM transitions WHERE job_id = ? ORDER BY id ASC",
    ).all(jobId) as TransitionRow[];

    return rows.map((r) => ({
      from: r.from_state as State,
      to: r.to_state as State,
      trigger: r.trigger as StateTransition["trigger"],
      agent: r.agent_id,
      timestamp: r.timestamp,
      detail: r.detail ?? undefined,
    }));
  }
}
