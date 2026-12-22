/**
 * Eviction-safe SQLite persistence of the kernel inside `SectorDO`'s `sector_meta` table.
 * The large collections are split over many rows, so every row stays far below the 2 MB
 * value limit and only rows that changed are written.
 */

import type { WorldState } from "@revirra/kernel";
import type { DoStorageLike, JsonRecord } from "../cf-types.ts";
import { isRecord, parseJson, readNumber, readString } from "../util.ts";
import type { ObserverLog } from "./observer-log.ts";

const CORE_KEY = "kernel_snapshot_json";

/** `WorldState` collections kept outside the core row, with how many entries share one row. */
const COLLECTIONS = [
  { name: "cells", idField: "h3Index", perRow: 100 },
  { name: "agents", idField: "agentId", perRow: 10 },
  { name: "structures", idField: "structureId", perRow: 100 },
  { name: "plates", idField: "plateId", perRow: 300 },
] as const;

export interface SnapshotEnvelope {
  kernelState: WorldState;
  /** Charted cells per node. */
  discovered: Record<string, string[]>;
  observerLog: ObserverLog;
  devPacingMode: string | null;
}

/** Rows last written per storage, so unchanged terrain is not rewritten on every command. */
const writtenRows = new WeakMap<DoStorageLike, Map<string, string>>();

const rowKey = (name: string, index: number): string => `kernel_${name}:${String(index)}`;

function toRows(envelope: SnapshotEnvelope): Map<string, string> {
  const rows = new Map<string, string>();
  const rowCounts: Record<string, number> = {};
  for (const { name, perRow } of COLLECTIONS) {
    const entries = Object.values(envelope.kernelState[name]);
    const count = Math.ceil(entries.length / perRow);
    for (let i = 0; i < count; i += 1) rows.set(rowKey(name, i), JSON.stringify(entries.slice(i * perRow, (i + 1) * perRow)));
    rowCounts[name] = count;
  }
  rows.set("kernel_observer", JSON.stringify(envelope.observerLog));
  rows.set("kernel_discovered", JSON.stringify(envelope.discovered));
  const kernelState = { ...envelope.kernelState, cells: {}, agents: {}, structures: {}, plates: {} };
  rows.set(CORE_KEY, JSON.stringify({ kernelState, devPacingMode: envelope.devPacingMode, rowCounts }));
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
    for (const key of previous?.keys() ?? []) {
      if (!rows.has(key)) storage.sql.exec("DELETE FROM sector_meta WHERE key = ?", key);
    }
  });
  writtenRows.set(storage, rows);
}

function readRow(storage: DoStorageLike, key: string): unknown {
  const first = storage.sql.exec("SELECT value FROM sector_meta WHERE key = ?", key).toArray()[0];
  return parseJson(first ? (readString(first, "value") ?? "") : "");
}

/** The persisted rows were written by `saveKernelSnapshot` from a typed `WorldState`. */
function isEnvelope(value: unknown): value is SnapshotEnvelope {
  return isRecord(value) && isRecord(value["kernelState"]) && isRecord(value["discovered"]) && isRecord(value["observerLog"]);
}

function readCollection(storage: DoStorageLike, name: string, idField: string, count: number): JsonRecord | null {
  const out: JsonRecord = {};
  for (let i = 0; i < count; i += 1) {
    const entries = readRow(storage, rowKey(name, i));
    if (!Array.isArray(entries)) return null;
    for (const entry of entries.filter(isRecord)) out[readString(entry, idField) ?? ""] = entry;
  }
  return out;
}

export function readKernelSnapshot(storage: DoStorageLike): SnapshotEnvelope | null {
  const core = readRow(storage, CORE_KEY);
  if (!isRecord(core) || !isRecord(core["kernelState"])) return null;
  // Sectors saved before the split kept everything except cells in the core row.
  const rowCounts = isRecord(core["rowCounts"]) ? core["rowCounts"] : { cells: core["cellChunkCount"] };
  const kernelState: JsonRecord = { ...core["kernelState"] };
  for (const { name, idField } of COLLECTIONS) {
    const count = readNumber(rowCounts, name);
    if (count === undefined) continue;
    const collection = readCollection(storage, name, idField, count);
    if (!collection) return null;
    kernelState[name] = collection;
  }
  const envelope: unknown = {
    kernelState,
    discovered: core["discovered"] ?? readRow(storage, "kernel_discovered"),
    observerLog: core["observerLog"] ?? readRow(storage, "kernel_observer"),
    devPacingMode: core["devPacingMode"] ?? null,
  };
  return isEnvelope(envelope) ? envelope : null;
}
