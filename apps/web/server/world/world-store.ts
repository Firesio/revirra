/**
 * `WorldDO` SQLite: the only copy of the world. Units and structures share rows in small
 * groups, ground is stored per cell and only once something changed it, and a row is written
 * only when its text differs from what is already there.
 *
 * Drizzle holds the schema, the migrations and the reads. The writes of a sub-tick stay
 * prepared statements: nothing is built per row, and `OR REPLACE` / `OR IGNORE` are exact.
 */

import type { HexCell, WorldState } from "@revirra/kernel";
import { eq, inArray, like } from "drizzle-orm";
import { drizzle, type DrizzleSqliteDODatabase } from "drizzle-orm/durable-sqlite";
import { migrate } from "drizzle-orm/durable-sqlite/migrator";
import migrations from "../db/world-migrations/migrations.js";
import { worldCharted, worldGround, worldMeta } from "../db/world-schema.ts";
import { isRecord, parseJson, readNumber, readString, type JsonRecord } from "../util.ts";
import type { DealingsLog } from "./dealings.ts";
import { isAlive } from "./ground-loader.ts";
import type { HomeLog } from "./home-log.ts";
import type { ObserverLog } from "./observer-log.ts";
import type { Tale } from "./story-log.ts";
import type { WorldMode } from "./world-types.ts";

/** `WorldState` collections kept outside the core row, with how many entries share one row. */
const COLLECTIONS = [
  { name: "agents", idField: "agentId", perRow: 10 },
  { name: "structures", idField: "structureId", perRow: 50 },
  { name: "plates", idField: "plateId", perRow: 200 },
  { name: "marks", idField: "markId", perRow: 200 },
] as const;

/** SQLite in a Durable Object binds at most 100 values per statement. */
const MAX_BINDINGS = 100;

export interface SavedWorld {
  /** Without its ground: cells are read one by one as they are needed. */
  kernelState: WorldState;
  observerLog: ObserverLog;
  /** Checked by `parseDealings`: missing in worlds saved before it was kept. */
  dealings?: unknown;
  /** By node, checked by `NodeHomes`: missing in worlds saved before it was kept. */
  homes?: ReadonlyMap<string, unknown>;
  /** By slot, checked by `StoryBook`: missing in worlds saved before it was kept. */
  stories?: ReadonlyMap<string, unknown>;
  devPacingMode: string | null;
}

export interface WorldChanges extends SavedWorld {
  dealings: DealingsLog;
  /** Cells that changed since the last save. */
  ground: readonly HexCell[];
  /** Cells charted since the last save. */
  charted: readonly { readonly nodeId: string; readonly h3: string }[];
  /** Nodes whose own log changed since the last save. */
  homeLogs: readonly { readonly nodeId: string; readonly log: HomeLog }[];
  /** Stories that changed since the last save, each in its slot. */
  tales: readonly { readonly slot: number; readonly tale: Tale }[];
}

type SavedCell = Omit<HexCell, "h3Index" | "lat" | "lon" | "neighbors" | "regionH3" | "elevationM" | "reliefM" | "biome" | "isWater" | "fordableRuin" | "ambientAir">;

/** What can change about a cell; the rest always follows from its place on Earth. */
function toSavedCell(cell: HexCell): SavedCell {
  const { sunlightIndex, windIndex, geothermalIndex, waterAvailability, urbanRuinDensity, poi, resources, groundItems } = cell;
  const { revivalMetrics, tailingsLoad, busBufferKwh, occupiedByUnitId, isGreenHex, revivedByNodeId, traces, dug, flora } = cell;
  return {
    sunlightIndex, windIndex, geothermalIndex, waterAvailability, urbanRuinDensity, poi, resources, groundItems,
    revivalMetrics, tailingsLoad, busBufferKwh, occupiedByUnitId, isGreenHex, revivedByNodeId, traces, dug, flora,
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

const HOME_PREFIX = "home:";
const STORY_PREFIX = "story:";

const rowKey = (name: string, index: number): string => `${name}:${String(index)}`;

function toRows(world: WorldChanges): Map<string, string> {
  const rows = new Map<string, string>();
  const rowCounts: Record<string, number> = {};
  for (const { name, perRow } of COLLECTIONS) {
    const entries = Object.values(world.kernelState[name]);
    const count = Math.ceil(entries.length / perRow);
    for (let i = 0; i < count; i += 1) rows.set(rowKey(name, i), JSON.stringify(entries.slice(i * perRow, (i + 1) * perRow)));
    rowCounts[name] = count;
  }
  const kernelState = { ...world.kernelState, cells: {}, agents: {}, structures: {}, plates: {}, marks: {}, dirtyCells: [] };
  rows.set("observer", JSON.stringify(world.observerLog));
  rows.set("dealings", JSON.stringify(world.dealings));
  // A row for each node, so that news of one never writes the others again.
  for (const { nodeId, log } of world.homeLogs) rows.set(`${HOME_PREFIX}${nodeId}`, JSON.stringify(log));
  for (const { slot, tale } of world.tales) rows.set(`${STORY_PREFIX}${String(slot)}`, JSON.stringify(tale));
  rows.set("core", JSON.stringify({ kernelState, devPacingMode: world.devPacingMode, rowCounts }));
  return rows;
}

export class WorldStore {
  private readonly storage: DurableObjectStorage;
  private readonly db: DrizzleSqliteDODatabase;
  /** What is on disk already, so unchanged rows are not written again. */
  private readonly written = new Map<string, string>();

  constructor(storage: DurableObjectStorage) {
    this.storage = storage;
    this.db = drizzle(storage);
  }

  /** Brings the tables up to date; nothing else may run meanwhile. */
  migrate(): Promise<void> {
    return migrate(this.db, migrations);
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
      for (const row of this.db.select({ h3: worldGround.h3, value: worldGround.value }).from(worldGround).where(inArray(worldGround.h3, part)).all()) {
        const cell = parseJson(row.value);
        if (isSavedCell(cell)) found.set(row.h3, cell);
      }
    }
    return found;
  }

  /** Cells to keep simulating after a restart. */
  readAliveCells(): string[] {
    return this.db.select({ h3: worldGround.h3 }).from(worldGround).where(eq(worldGround.alive, 1)).all().map((row) => row.h3);
  }

  readCharted(): { nodeId: string; h3: string }[] {
    return this.db.select().from(worldCharted).all();
  }

  readWorld(): SavedWorld | null {
    const core = parseJson(this.readValue("core") ?? "");
    if (!isRecord(core) || !isRecord(core["kernelState"]) || !isRecord(core["rowCounts"])) return null;
    const kernelState: JsonRecord = { ...core["kernelState"] };
    for (const { name, idField } of COLLECTIONS) kernelState[name] = this.readCollection(name, idField, readNumber(core["rowCounts"], name) ?? 0);
    const world: unknown = { kernelState, observerLog: parseJson(this.readValue("observer") ?? ""), dealings: parseJson(this.readValue("dealings") ?? ""), homes: this.readPrefixed(HOME_PREFIX), stories: this.readPrefixed(STORY_PREFIX), devPacingMode: core["devPacingMode"] ?? null };
    return isSavedWorld(world) ? world : null;
  }

  private readPrefixed(prefix: string): Map<string, unknown> {
    const rows = this.db.select().from(worldMeta).where(like(worldMeta.key, `${prefix}%`)).all();
    return new Map(rows.map(({ key, value }) => [key.slice(prefix.length), parseJson(value)]));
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
    const value = this.db.select({ value: worldMeta.value }).from(worldMeta).where(eq(worldMeta.key, key)).get()?.value;
    if (value !== undefined) this.written.set(key, value);
    return value;
  }

  private putMeta(key: string, value: string): void {
    this.storage.sql.exec("INSERT OR REPLACE INTO world_meta (key, value) VALUES (?, ?)", key, value);
  }
}
