/**
 * `SectorDO` SQLite single-writer storage layer: schema bootstrap, eviction-safe hydration,
 * and atomic dirty-row flush inside `ctx.storage.transactionSync()`.
 */

import type { DoStorageLike, JsonRecord } from "../cf-types.ts";
import { readNumber, readString } from "../util.ts";
import type {
  SectorCellRecord,
  SectorMode,
  SectorStepOutput,
  SectorStructureRecord,
  SectorTimerRecord,
  SectorUnitRecord,
  SectorWorldSnapshot,
} from "./kernel-port.ts";

export function ensureSectorSchema(storage: DoStorageLike): void {
  storage.transactionSync(() => {
    storage.sql.exec("CREATE TABLE IF NOT EXISTS sector_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
    storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS cells (h3_index TEXT PRIMARY KEY, terrain TEXT NOT NULL, soil_ph REAL NOT NULL, revived INTEGER NOT NULL, payload_json TEXT NOT NULL)",
    );
    storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS units (unit_id TEXT PRIMARY KEY, callsign TEXT NOT NULL, lifecycle TEXT NOT NULL, hosting_mode TEXT NOT NULL, h3_index TEXT NOT NULL, battery_pct REAL NOT NULL, hull_pct REAL NOT NULL, daily_turns_used INTEGER NOT NULL, daily_tokens_used INTEGER NOT NULL, daily_token_hold INTEGER NOT NULL, wake_nonce TEXT, wake_lock_until_ms INTEGER NOT NULL, has_active_tasks INTEGER NOT NULL, payload_json TEXT NOT NULL)",
    );
    storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS structures (structure_id TEXT PRIMARY KEY, h3_index TEXT NOT NULL, template TEXT NOT NULL, payload_json TEXT NOT NULL)",
    );
    storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS timers (timer_id TEXT PRIMARY KEY, kind TEXT NOT NULL, due_ms INTEGER NOT NULL, unit_id TEXT, payload_json TEXT NOT NULL)",
    );
  });
}

function parseMode(raw: string | undefined): SectorMode {
  if (raw === "ACTIVE_PACING" || raw === "IDLE_SLEEP" || raw === "SEALED") {
    return raw;
  }
  return "UNINITIALIZED";
}

function parseLifecycle(raw: string | undefined): SectorUnitRecord["lifecycle"] {
  switch (raw) {
    case "JOINING":
    case "INTRODUCING":
    case "DROPPING":
    case "ACTIVE":
    case "SEALED_STANDBY":
    case "BLACKOUT":
    case "SHUTDOWN":
    case "DESTROYED":
      return raw;
    default:
      return "ACTIVE";
  }
}

function parseHostingMode(raw: string | undefined): SectorUnitRecord["hosting_mode"] {
  return raw === "house" || raw === "mcp" ? raw : "link";
}

function decodeCell(row: JsonRecord): SectorCellRecord | null {
  const h3 = readString(row, "h3_index");
  const terrain = readString(row, "terrain");
  const soilPh = readNumber(row, "soil_ph");
  const revived = readNumber(row, "revived");
  const payload = readString(row, "payload_json");
  if (!h3 || !terrain || soilPh === undefined || revived === undefined || payload === undefined) {
    return null;
  }
  return { h3_index: h3, terrain, soil_ph: soilPh, revived: revived !== 0, payload_json: payload };
}

function decodeUnit(row: JsonRecord): SectorUnitRecord | null {
  const unitId = readString(row, "unit_id");
  const callsign = readString(row, "callsign");
  const h3 = readString(row, "h3_index");
  if (!unitId || !callsign || !h3) {
    return null;
  }
  return {
    unit_id: unitId,
    callsign,
    lifecycle: parseLifecycle(readString(row, "lifecycle")),
    hosting_mode: parseHostingMode(readString(row, "hosting_mode")),
    h3_index: h3,
    battery_pct: readNumber(row, "battery_pct") ?? 100,
    hull_pct: readNumber(row, "hull_pct") ?? 100,
    daily_turns_used: readNumber(row, "daily_turns_used") ?? 0,
    daily_tokens_used: readNumber(row, "daily_tokens_used") ?? 0,
    daily_token_hold: readNumber(row, "daily_token_hold") ?? 0,
    wake_nonce: readString(row, "wake_nonce") ?? null,
    wake_lock_until_ms: readNumber(row, "wake_lock_until_ms") ?? 0,
    has_active_tasks: (readNumber(row, "has_active_tasks") ?? 0) !== 0,
    payload_json: readString(row, "payload_json") ?? "{}",
  };
}

function hydrateStructuresAndTimers(storage: DoStorageLike): {
  structures: Map<string, SectorStructureRecord>;
  timers: Map<string, SectorTimerRecord>;
} {
  const structures = new Map<string, SectorStructureRecord>();
  for (const row of storage.sql.exec("SELECT * FROM structures").toArray()) {
    const id = readString(row, "structure_id");
    const h3 = readString(row, "h3_index");
    const template = readString(row, "template");
    if (id && h3 && template) {
      structures.set(id, { structure_id: id, h3_index: h3, template, payload_json: readString(row, "payload_json") ?? "{}" });
    }
  }
  const timers = new Map<string, SectorTimerRecord>();
  for (const row of storage.sql.exec("SELECT * FROM timers").toArray()) {
    const id = readString(row, "timer_id");
    const kind = readString(row, "kind");
    const dueMs = readNumber(row, "due_ms");
    if (id && kind && dueMs !== undefined) {
      timers.set(id, { timer_id: id, kind, due_ms: dueMs, unit_id: readString(row, "unit_id") ?? null, payload_json: readString(row, "payload_json") ?? "{}" });
    }
  }
  return { structures, timers };
}

export function hydrateSectorWorld(storage: DoStorageLike, defaultSectorId: string): SectorWorldSnapshot {
  const meta = new Map<string, string>();
  for (const row of storage.sql.exec("SELECT key, value FROM sector_meta").toArray()) {
    const k = readString(row, "key");
    const v = readString(row, "value");
    if (k && v !== undefined) {
      meta.set(k, v);
    }
  }
  const cells = new Map<string, SectorCellRecord>();
  for (const row of storage.sql.exec("SELECT * FROM cells").toArray()) {
    const c = decodeCell(row);
    if (c) {
      cells.set(c.h3_index, c);
    }
  }
  const units = new Map<string, SectorUnitRecord>();
  for (const row of storage.sql.exec("SELECT * FROM units").toArray()) {
    const u = decodeUnit(row);
    if (u) {
      units.set(u.unit_id, u);
    }
  }
  const { structures, timers } = hydrateStructuresAndTimers(storage);
  return {
    sector_id: meta.get("sector_id") ?? defaultSectorId,
    mode: parseMode(meta.get("mode")),
    subtick: Number(meta.get("subtick") ?? "0"),
    epoch_iso: meta.get("epoch_iso") ?? "2427-04-12T08:00:00Z",
    cells,
    units,
    structures,
    timers,
  };
}

function flushDirtyUnits(storage: DoStorageLike, world: SectorWorldSnapshot, unitIds: readonly string[]): void {
  const sql =
    "INSERT OR REPLACE INTO units (unit_id, callsign, lifecycle, hosting_mode, h3_index, battery_pct, hull_pct, daily_turns_used, daily_tokens_used, daily_token_hold, wake_nonce, wake_lock_until_ms, has_active_tasks, payload_json) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)";
  for (const id of unitIds) {
    const u = world.units.get(id);
    if (!u) {
      continue;
    }
    storage.sql.exec(
      sql,
      u.unit_id,
      u.callsign,
      u.lifecycle,
      u.hosting_mode,
      u.h3_index,
      u.battery_pct,
      u.hull_pct,
      u.daily_turns_used,
      u.daily_tokens_used,
      u.daily_token_hold,
      u.wake_nonce,
      u.wake_lock_until_ms,
      u.has_active_tasks ? 1 : 0,
      u.payload_json,
    );
  }
}

function flushDirtyCellsAndStructures(storage: DoStorageLike, world: SectorWorldSnapshot, step: SectorStepOutput): void {
  for (const h3 of step.dirty_cells) {
    const c = world.cells.get(h3);
    if (c) {
      storage.sql.exec(
        "INSERT OR REPLACE INTO cells (h3_index, terrain, soil_ph, revived, payload_json) VALUES (?, ?, ?, ?, ?)",
        c.h3_index,
        c.terrain,
        c.soil_ph,
        c.revived ? 1 : 0,
        c.payload_json,
      );
    }
  }
  for (const sid of step.dirty_structures) {
    const s = world.structures.get(sid);
    if (s) {
      storage.sql.exec(
        "INSERT OR REPLACE INTO structures (structure_id, h3_index, template, payload_json) VALUES (?, ?, ?, ?)",
        s.structure_id,
        s.h3_index,
        s.template,
        s.payload_json,
      );
    }
  }
}

export function flushDirtyWorld(storage: DoStorageLike, world: SectorWorldSnapshot, step: SectorStepOutput): void {
  storage.transactionSync(() => {
    storage.sql.exec("INSERT OR REPLACE INTO sector_meta (key, value) VALUES (?, ?)", "sector_id", world.sector_id);
    storage.sql.exec("INSERT OR REPLACE INTO sector_meta (key, value) VALUES (?, ?)", "mode", world.mode);
    storage.sql.exec("INSERT OR REPLACE INTO sector_meta (key, value) VALUES (?, ?)", "subtick", String(world.subtick));
    storage.sql.exec("INSERT OR REPLACE INTO sector_meta (key, value) VALUES (?, ?)", "epoch_iso", world.epoch_iso);
    flushDirtyUnits(storage, world, step.dirty_units);
    flushDirtyCellsAndStructures(storage, world, step);
    for (const timerId of step.deleted_timers) {
      storage.sql.exec("DELETE FROM timers WHERE timer_id = ?", timerId);
    }
    for (const t of step.upserted_timers) {
      storage.sql.exec(
        "INSERT OR REPLACE INTO timers (timer_id, kind, due_ms, unit_id, payload_json) VALUES (?, ?, ?, ?, ?)",
        t.timer_id,
        t.kind,
        t.due_ms,
        t.unit_id,
        t.payload_json,
      );
    }
  });
}
