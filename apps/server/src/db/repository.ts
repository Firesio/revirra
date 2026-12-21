/** Append-only idempotent D1 repository (never used for live mutable SectorDO state). */

import type { D1DatabaseLike, JsonRecord } from "../cf-types.ts";
import { readNumber, readString } from "../util.ts";

export interface ArchiveEventRow {
  event_id: string;
  sector_id: string;
  subtick: number;
  epoch_iso: string;
  event_type: string;
  actor_unit_id: string | null;
  h3_index: string | null;
  payload_json: string;
  created_at_ms: number;
}

export interface HighlightRow {
  highlight_id: string;
  sector_id: string;
  subtick: number;
  epoch_iso: string;
  score: number;
  category: string;
  unit_id: string | null;
  summary: string;
  say_text: string | null;
  think_text: string | null;
  created_at_ms: number;
}

export interface ChronicleRow {
  chronicle_id: string;
  sector_id: string;
  day_utc: string;
  title: string;
  body_markdown: string;
  stats_json: string;
  created_at_ms: number;
}

export interface DeadLetterRow {
  dlq_id: string;
  queue_name: string;
  sector_id: string | null;
  unit_id: string | null;
  wake_nonce: string | null;
  reason: string;
  payload_json: string;
  received_at_ms: number;
}

export interface BeliefBreakRow {
  break_id: string;
  sector_id: string;
  unit_id: string;
  subtick: number;
  source_kind: string;
  matched_terms_json: string;
  excerpt: string;
  created_at_ms: number;
}

export interface DirectiveAckRow {
  ack_id: string;
  sector_id: string;
  unit_id: string;
  directive_id: string;
  status: string;
  reason: string;
  subtick: number;
  created_at_ms: number;
}

export class ArchiveRepository {
  private readonly db: D1DatabaseLike;

  constructor(db: D1DatabaseLike) {
    this.db = db;
  }

  async appendEvents(rows: readonly ArchiveEventRow[]): Promise<void> {
    if (rows.length === 0) {
      return;
    }
    const sql =
      "INSERT OR IGNORE INTO events (event_id, sector_id, subtick, epoch_iso, event_type, actor_unit_id, h3_index, payload_json, created_at_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)";
    const stmts = rows.map((r) =>
      this.db
        .prepare(sql)
        .bind(
          r.event_id,
          r.sector_id,
          r.subtick,
          r.epoch_iso,
          r.event_type,
          r.actor_unit_id,
          r.h3_index,
          r.payload_json,
          r.created_at_ms,
        ),
    );
    await this.db.batch(stmts);
  }

  async appendHighlights(rows: readonly HighlightRow[]): Promise<void> {
    if (rows.length === 0) {
      return;
    }
    const sql =
      "INSERT OR IGNORE INTO highlights (highlight_id, sector_id, subtick, epoch_iso, score, category, unit_id, summary, say_text, think_text, created_at_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)";
    const stmts = rows.map((r) =>
      this.db
        .prepare(sql)
        .bind(
          r.highlight_id,
          r.sector_id,
          r.subtick,
          r.epoch_iso,
          r.score,
          r.category,
          r.unit_id,
          r.summary,
          r.say_text,
          r.think_text,
          r.created_at_ms,
        ),
    );
    await this.db.batch(stmts);
  }

  async appendChronicle(row: ChronicleRow): Promise<void> {
    await this.db
      .prepare(
        "INSERT OR IGNORE INTO chronicles (chronicle_id, sector_id, day_utc, title, body_markdown, stats_json, created_at_ms) VALUES (?, ?, ?, ?, ?, ?, ?)",
      )
      .bind(row.chronicle_id, row.sector_id, row.day_utc, row.title, row.body_markdown, row.stats_json, row.created_at_ms)
      .run();
  }

  async recordDeadLetter(row: DeadLetterRow): Promise<void> {
    await this.db
      .prepare(
        "INSERT OR IGNORE INTO dead_letters (dlq_id, queue_name, sector_id, unit_id, wake_nonce, reason, payload_json, received_at_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .bind(
        row.dlq_id,
        row.queue_name,
        row.sector_id,
        row.unit_id,
        row.wake_nonce,
        row.reason,
        row.payload_json,
        row.received_at_ms,
      )
      .run();
  }

  async recordBeliefBreak(row: BeliefBreakRow): Promise<void> {
    await this.db
      .prepare(
        "INSERT OR IGNORE INTO belief_breaks (break_id, sector_id, unit_id, subtick, source_kind, matched_terms_json, excerpt, created_at_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .bind(
        row.break_id,
        row.sector_id,
        row.unit_id,
        row.subtick,
        row.source_kind,
        row.matched_terms_json,
        row.excerpt,
        row.created_at_ms,
      )
      .run();
  }

  async recordDirectiveAck(row: DirectiveAckRow): Promise<void> {
    await this.db
      .prepare(
        "INSERT OR IGNORE INTO directive_acks (ack_id, sector_id, unit_id, directive_id, status, reason, subtick, created_at_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      )
      .bind(
        row.ack_id,
        row.sector_id,
        row.unit_id,
        row.directive_id,
        row.status,
        row.reason,
        row.subtick,
        row.created_at_ms,
      )
      .run();
  }

  async listRecentHighlights(sectorId: string, limit = 25): Promise<HighlightRow[]> {
    const safeLimit = Math.max(1, Math.min(100, Math.floor(limit)));
    const res = await this.db
      .prepare(
        "SELECT highlight_id, sector_id, subtick, epoch_iso, score, category, unit_id, summary, say_text, think_text, created_at_ms FROM highlights WHERE sector_id = ? ORDER BY score DESC, subtick DESC LIMIT ?",
      )
      .bind(sectorId, safeLimit)
      .all();
    return res.results.map(parseHighlightRow).filter((r): r is HighlightRow => r !== null);
  }
}

function parseHighlightRow(row: JsonRecord): HighlightRow | null {
  const highlightId = readString(row, "highlight_id");
  const sectorId = readString(row, "sector_id");
  const subtick = readNumber(row, "subtick");
  const epochIso = readString(row, "epoch_iso");
  const score = readNumber(row, "score");
  const category = readString(row, "category");
  const summary = readString(row, "summary");
  const createdAt = readNumber(row, "created_at_ms");
  if (!highlightId || !sectorId || subtick === undefined || !epochIso || score === undefined || !category || !summary || createdAt === undefined) {
    return null;
  }
  return {
    highlight_id: highlightId,
    sector_id: sectorId,
    subtick,
    epoch_iso: epochIso,
    score,
    category,
    unit_id: readString(row, "unit_id") ?? null,
    summary,
    say_text: readString(row, "say_text") ?? null,
    think_text: readString(row, "think_text") ?? null,
    created_at_ms: createdAt,
  };
}
