/**
 * Eviction-safe SQLite persistence of the kernel inside `SectorDO`'s `sector_meta` table:
 * one core row plus `kernel_cells:<n>` rows, writing only the rows that changed.
 */

import type { WorldState } from "@revirra/kernel";
import type { DoStorageLike, JsonRecord } from "../cf-types.ts";
import { isRecord, parseJson, readString } from "../util.ts";
import { parseBeliefMap } from "./belief-monitor.ts";
import type { ObserverLog } from "./telemetry.ts";

const KERNEL_SNAPSHOT_KEY = "kernel_snapshot_json";
const CELL_CHUNK_KEY = "kernel_cells:";
/** Keeps each row far below the 2 MB SQLite value limit. */
const CELLS_PER_CHUNK = 100;

export interface SnapshotEnvelope {
  kernelState: WorldState;
  discovered: Record<string, string[]>;
  observerLog: ObserverLog;
  devPacingMode: string | null;
}

/** Rows last written per storage, so unchanged terrain is not rewritten on every command. */
const writtenRows = new WeakMap<DoStorageLike, Map<string, string>>();

function toRows(envelope: SnapshotEnvelope): Map<string, string> {
  const rows = new Map<string, string>();
  const cells = Object.values(envelope.kernelState.cells);
  for (let i = 0; i < cells.length; i += CELLS_PER_CHUNK) {
    rows.set(`${CELL_CHUNK_KEY}${String(rows.size)}`, JSON.stringify(cells.slice(i, i + CELLS_PER_CHUNK)));
  }
  const core = { ...envelope, kernelState: { ...envelope.kernelState, cells: {} }, cellChunkCount: rows.size };
  rows.set(KERNEL_SNAPSHOT_KEY, JSON.stringify(core));
  return rows;
}

export function saveKernelSnapshot(storage: DoStorageLike, envelope: SnapshotEnvelope): void {
  const rows = toRows(envelope);
  const previous = writtenRows.get(storage);
  storage.transactionSync(() => {
    for (const [key, value] of rows) {
      if (previous?.get(key) === value) continue;
      storage.sql.exec("INSERT OR REPLACE INTO sector_meta (key, value) VALUES (?, ?)", key, value);
    }
  });
  writtenRows.set(storage, rows);
}

function readMeta(storage: DoStorageLike, key: string): string | null {
  const first = storage.sql.exec("SELECT value FROM sector_meta WHERE key = ?", key).toArray()[0];
  return first ? (readString(first, "value") ?? null) : null;
}

/** The persisted rows were written by `saveKernelSnapshot` from a typed `WorldState`. */
function isEnvelope(value: unknown): value is SnapshotEnvelope {
  return isRecord(value) && isRecord(value["kernelState"]) && isRecord(value["discovered"]) && isRecord(value["observerLog"]);
}

export function readKernelSnapshot(storage: DoStorageLike): SnapshotEnvelope | null {
  const core = parseJson(readMeta(storage, KERNEL_SNAPSHOT_KEY) ?? "");
  if (!isRecord(core) || typeof core["cellChunkCount"] !== "number" || !isRecord(core["kernelState"])) return null;
  const cells: JsonRecord = {};
  for (let i = 0; i < core["cellChunkCount"]; i += 1) {
    const chunk = parseJson(readMeta(storage, `${CELL_CHUNK_KEY}${String(i)}`) ?? "");
    if (!Array.isArray(chunk)) return null;
    for (const cell of chunk.filter(isRecord)) cells[readString(cell, "h3Index") ?? ""] = cell;
  }
  const envelope: unknown = { ...core, kernelState: { ...core["kernelState"], cells } };
  return isEnvelope(envelope) ? envelope : null;
}

export function parseDiscoveredMap(raw: unknown): Map<string, Set<string>> {
  const map = new Map<string, Set<string>>();
  if (!isRecord(raw)) {
    return map;
  }
  for (const [unitId, arr] of Object.entries(raw)) {
    if (Array.isArray(arr)) {
      map.set(unitId, new Set(arr.filter((x): x is string => typeof x === "string")));
    }
  }
  return map;
}

function parseThoughts(raw: unknown): ObserverLog["thoughts"] {
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw.filter(isRecord).map((r) => ({
    subtick: typeof r["subtick"] === "number" ? r["subtick"] : 0,
    epochMin: typeof r["epochMin"] === "number" ? r["epochMin"] : 0,
    unitId: readString(r, "unitId") ?? "",
    callsign: readString(r, "callsign") ?? "",
    tool: readString(r, "tool") ?? "",
    diagNote: readString(r, "diagNote") ?? "",
  }));
}

function parseTransmissions(raw: unknown): ObserverLog["transmissions"] {
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw.filter(isRecord).map((r) => ({
    subtick: typeof r["subtick"] === "number" ? r["subtick"] : 0,
    epochMin: typeof r["epochMin"] === "number" ? r["epochMin"] : 0,
    fromUnitId: readString(r, "fromUnitId") ?? "",
    fromCallsign: readString(r, "fromCallsign") ?? "",
    scope: readString(r, "scope") ?? "local",
    channel: readString(r, "channel") ?? "local",
    message: readString(r, "message") ?? "",
    recipients: typeof r["recipients"] === "number" ? r["recipients"] : 0,
  }));
}

function parseOutcomes(raw: unknown): ObserverLog["commandOutcomes"] {
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw.filter(isRecord).map((r) => ({
    subtick: typeof r["subtick"] === "number" ? r["subtick"] : 0,
    unitId: readString(r, "unitId") ?? "",
    tool: readString(r, "tool") ?? "",
    ok: r["ok"] === true,
    summary: readString(r, "summary") ?? "",
  }));
}

export function parseObserverLog(raw: unknown): ObserverLog {
  if (!isRecord(raw)) {
    return { thoughts: [], transmissions: [], commandOutcomes: [], beliefByUnit: {} };
  }
  return {
    thoughts: parseThoughts(raw["thoughts"]),
    transmissions: parseTransmissions(raw["transmissions"]),
    commandOutcomes: parseOutcomes(raw["commandOutcomes"]),
    beliefByUnit: parseBeliefMap(raw["beliefByUnit"]),
  };
}
