/**
 * `WorldDO` SQLite: the only copy of the world. Units and structures share rows in small
 * groups, ground is stored per cell and only once something changed it, and a row is written
 * only when its text differs from what is already there.
 */

import type { HexCell, WorldState } from "@revirra/kernel";
import type { DoStorageLike, JsonRecord } from "../cf-types.ts";
import { isRecord, parseJson, readNumber, readString } from "../util.ts";
import type { ObserverLog } from "./observer-log.ts";
import type { WorldMode } from "./world-types.ts";

const SCHEMA = [
  "CREATE TABLE IF NOT EXISTS world_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL) WITHOUT ROWID",
  "CREATE TABLE IF NOT EXISTS world_ground (h3 TEXT PRIMARY KEY, alive INTEGER NOT NULL, value TEXT NOT NULL) WITHOUT ROWID",
  "CREATE TABLE IF NOT EXISTS world_charted (node_id TEXT NOT NULL, h3 TEXT NOT NULL, PRIMARY KEY (node_id, h3)) WITHOUT ROWID",
] as const;

/** `WorldState` collections kept outside the core row, with how many entries share one row. */
const COLLECTIONS = [
  { name: "agents", idField: "agentId", perRow: 10 },
  { name: "structures", idField: "structureId", perRow: 50 },
  { name: "plates", idField: "plateId", perRow: 200 },
] as const;

/** SQLite in a Durable Object binds at most 100 values per statement. */
const MAX_BINDINGS = 100;

export interface SavedWorld {
  /** Without its ground: cells are read one by one as they are needed. */
  kernelState: WorldState;
  observerLog: ObserverLog;
  devPacingMode: string | null;
}

export interface WorldChanges extends SavedWorld {
  /** Cells that changed since the last save. */
  ground: readonly HexCell[];
  /** Cells charted since the last save. */
  charted: readonly { readonly nodeId: string; readonly h3: string }[];
}

/** Ground that changes by itself keeps being simulated even with nobody there. */
export function isAlive(cell: HexCell): boolean {
  return cell.tailingsLoad > 0 || cell.revivalMetrics.biomass > 0;
}

type SavedCell = Omit<HexCell, "h3Index" | "lat" | "lon" | "neighbors" | "regionH3" | "elevationM" | "biome" | "isWater" | "fordableRuin" | "ambientAir">;

/** What can change about a cell; the rest always follows from its place on Earth. */
function toSavedCell(cell: HexCell): SavedCell {
  const { sunlightIndex, windIndex, geothermalIndex, waterAvailability, urbanRuinDensity, poi, resources, groundItems } = cell;
  const { revivalMetrics, tailingsLoad, busBufferKwh, occupiedByUnitId, isGreenHex, revivedByNodeId } = cell;
  return {
    sunlightIndex, windIndex, geothermalIndex, waterAvailability, urbanRuinDensity, poi, resources, groundItems,
    revivalMetrics, tailingsLoad, busBufferKwh, occupiedByUnitId, isGreenHex, revivedByNodeId,
  };
}

/** Rows in `world_ground` are only ever written by `toSavedCell`. */
function isSavedCell(value: unknown): value is SavedCell {
  return isRecord(value) && isRecord(value["resources"]) && isRecord(value["revivalMetrics"]);
}

/** The persisted rows were written by `save` from a typed `WorldState`. */
function isSavedWorld(value: unknown): value is SavedWorld {
  return isRecord(value) && isRecord(value["kernelState"]) && isRecord(value["observerLog"]);
}

const rowKey = (name: string, index: number): string => `${name}:${String(index)}`;

function toRows(world: SavedWorld): Map<string, string> {
  const rows = new Map<string, string>();
  const rowCounts: Record<string, number> = {};
  for (const { name, perRow } of COLLECTIONS) {
    const entries = Object.values(world.kernelState[name]);
    const count = Math.ceil(entries.length / perRow);
    for (let i = 0; i < count; i += 1) rows.set(rowKey(name, i), JSON.stringify(entries.slice(i * perRow, (i + 1) * perRow)));
    rowCounts[name] = count;
  }
  const kernelState = { ...world.kernelState, cells: {}, agents: {}, structures: {}, plates: {}, dirtyCells: [] };
  rows.set("observer", JSON.stringify(world.observerLog));
  rows.set("core", JSON.stringify({ kernelState, devPacingMode: world.devPacingMode, rowCounts }));
  return rows;
}

export class WorldStore {
  private readonly storage: DoStorageLike;
  /** What is on disk already, so unchanged rows are not written again. */
  private readonly written = new Map<string, string>();

  constructor(storage: DoStorageLike) {
    this.storage = storage;
    for (const statement of SCHEMA) storage.sql.exec(statement);
  }

  readMode(): WorldMode {
    const raw = this.readValue("mode");
    return raw === "ACTIVE_PACING" || raw === "IDLE_SLEEP" ? raw : "UNINITIALIZED";
  }

  writeMode(mode: WorldMode): void {
    if (this.written.get("mode") === mode) return;
    this.putMeta("mode", mode);
    this.written.set("mode", mode);
  }

  /** Returns how many rows were written. */
  save(world: WorldChanges): number {
    const rows = toRows(world);
    const changed = [...rows].filter(([key, value]) => this.written.get(key) !== value);
    this.storage.transactionSync(() => {
      for (const [key, value] of changed) this.putMeta(key, value);
      for (const cell of world.ground) {
        this.storage.sql.exec("INSERT OR REPLACE INTO world_ground (h3, alive, value) VALUES (?, ?, ?)", cell.h3Index, isAlive(cell) ? 1 : 0, JSON.stringify(toSavedCell(cell)));
      }
      for (const { nodeId, h3 } of world.charted) {
        this.storage.sql.exec("INSERT OR IGNORE INTO world_charted (node_id, h3) VALUES (?, ?)", nodeId, h3);
      }
    });
    for (const [key, value] of changed) this.written.set(key, value);
    return changed.length + world.ground.length + world.charted.length;
  }

  readGround(cells: readonly string[]): Map<string, SavedCell> {
    const found = new Map<string, SavedCell>();
    for (let i = 0; i < cells.length; i += MAX_BINDINGS) {
      const part = cells.slice(i, i + MAX_BINDINGS);
      const rows = this.storage.sql.exec(`SELECT h3, value FROM world_ground WHERE h3 IN (${part.map(() => "?").join(",")})`, ...part).toArray();
      for (const row of rows) {
        const cell = parseJson(readString(row, "value") ?? "");
        if (isSavedCell(cell)) found.set(readString(row, "h3") ?? "", cell);
      }
    }
    return found;
  }

  /** Cells to keep simulating after a restart. */
  readAliveCells(): string[] {
    return this.storage.sql.exec("SELECT h3 FROM world_ground WHERE alive = 1").toArray().map((row) => readString(row, "h3") ?? "");
  }

  readCharted(): { nodeId: string; h3: string }[] {
    return this.storage.sql
      .exec("SELECT node_id, h3 FROM world_charted")
      .toArray()
      .map((row) => ({ nodeId: readString(row, "node_id") ?? "", h3: readString(row, "h3") ?? "" }));
  }

  readWorld(): SavedWorld | null {
    const core = parseJson(this.readValue("core") ?? "");
    if (!isRecord(core) || !isRecord(core["kernelState"]) || !isRecord(core["rowCounts"])) return null;
    const kernelState: JsonRecord = { ...core["kernelState"] };
    for (const { name, idField } of COLLECTIONS) kernelState[name] = this.readCollection(name, idField, readNumber(core["rowCounts"], name) ?? 0);
    const world: unknown = { kernelState, observerLog: parseJson(this.readValue("observer") ?? ""), devPacingMode: core["devPacingMode"] ?? null };
    return isSavedWorld(world) ? world : null;
  }

  private readCollection(name: string, idField: string, count: number): JsonRecord {
    const out: JsonRecord = {};
    for (let i = 0; i < count; i += 1) {
      const entries = parseJson(this.readValue(rowKey(name, i)) ?? "");
      if (!Array.isArray(entries)) throw new Error(`saved ${name} row ${String(i)} is missing`);
      for (const entry of entries.filter(isRecord)) out[readString(entry, idField) ?? ""] = entry;
    }
    return out;
  }

  private readValue(key: string): string | undefined {
    const row = this.storage.sql.exec("SELECT value FROM world_meta WHERE key = ?", key).toArray()[0];
    const value = row ? readString(row, "value") : undefined;
    if (value !== undefined) this.written.set(key, value);
    return value;
  }

  private putMeta(key: string, value: string): void {
    this.storage.sql.exec("INSERT OR REPLACE INTO world_meta (key, value) VALUES (?, ?)", key, value);
  }
}
