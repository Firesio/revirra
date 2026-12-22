/** Append-only idempotent D1 archive of highlights (never used for live `SectorDO` state). */

import type { D1DatabaseLike } from "../cf-types.ts";

export interface HighlightRow {
  highlight_id: string;
  sector_id: string;
  subtick: number;
  epoch_iso: string;
  score: number;
  category: string;
  unit_id: string | null;
  summary: string;
  created_at_ms: number;
}

const INSERT_HIGHLIGHT =
  "INSERT OR IGNORE INTO highlights (highlight_id, sector_id, subtick, epoch_iso, score, category, unit_id, summary, created_at_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)";

export async function appendHighlights(db: D1DatabaseLike, rows: readonly HighlightRow[]): Promise<void> {
  if (rows.length === 0) return;
  await db.batch(
    rows.map((r) =>
      db.prepare(INSERT_HIGHLIGHT).bind(r.highlight_id, r.sector_id, r.subtick, r.epoch_iso, r.score, r.category, r.unit_id, r.summary, r.created_at_ms),
    ),
  );
}
