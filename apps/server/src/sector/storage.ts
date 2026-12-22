/**
 * `SectorDO` SQLite: a single `sector_meta` table holding the pacing mode and the kernel
 * snapshot rows. The kernel state is the only copy of the world.
 */

import type { DoStorageLike } from "../cf-types.ts";
import { readString } from "../util.ts";
import type { SectorMode } from "./sector-types.ts";

export function ensureSectorSchema(storage: DoStorageLike): void {
  storage.sql.exec("CREATE TABLE IF NOT EXISTS sector_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
}

export function readSectorMode(storage: DoStorageLike): SectorMode {
  const row = storage.sql.exec("SELECT value FROM sector_meta WHERE key = ?", "mode").toArray()[0];
  const raw = row ? readString(row, "value") : undefined;
  return raw === "ACTIVE_PACING" || raw === "IDLE_SLEEP" ? raw : "UNINITIALIZED";
}

export function writeSectorMode(storage: DoStorageLike, mode: SectorMode): void {
  storage.sql.exec("INSERT OR REPLACE INTO sector_meta (key, value) VALUES (?, ?)", "mode", mode);
}
