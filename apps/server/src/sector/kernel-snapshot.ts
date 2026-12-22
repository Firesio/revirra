/**
 * Eviction-safe SQLite snapshot persistence for `RealSectorKernelAdapter` inside
 * `SectorDO`'s existing `sector_meta` table (zero schema migration required).
 */

import { sanitizeNodeId, type WorldState } from "@revirra/kernel";
import type { DoStorageLike, JsonRecord } from "../cf-types.ts";
import { isRecord, parseJson, readString } from "../util.ts";
import { parseBeliefMap } from "./belief-monitor.ts";
import type { SectorKernelPort } from "./kernel-port.ts";
import type { ObserverLog } from "./real-kernel-telemetry.ts";

const KERNEL_SNAPSHOT_KEY = "kernel_snapshot_json";

export function isSerializableKernel(kernel: SectorKernelPort): kernel is SectorKernelPort & { exportSnapshot(): string } {
  return "exportSnapshot" in kernel && typeof kernel.exportSnapshot === "function";
}

export function saveKernelSnapshot(storage: DoStorageLike, kernel: SectorKernelPort): void {
  if (!isSerializableKernel(kernel)) {
    return;
  }
  const serialized = kernel.exportSnapshot();
  storage.sql.exec("INSERT OR REPLACE INTO sector_meta (key, value) VALUES (?, ?)", KERNEL_SNAPSHOT_KEY, serialized);
}

export function readKernelSnapshotRaw(storage: DoStorageLike): string | null {
  const rows = storage.sql.exec("SELECT value FROM sector_meta WHERE key = ?", KERNEL_SNAPSHOT_KEY).toArray();
  const first = rows[0];
  return first ? (readString(first, "value") ?? null) : null;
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

export function parseSnapshotEnvelope(rawJson: string): JsonRecord | null {
  const parsed = parseJson(rawJson);
  return isRecord(parsed) ? parsed : null;
}

export function hydrateLegacyV3State(state: WorldState): void {
  for (const agent of Object.values(state.agents)) {
    if (!agent.nodeId) {
      agent.nodeId = sanitizeNodeId(agent.sponsorOperatorTag) || `node-${agent.agentId}`;
    }
  }
  for (const s of Object.values(state.structures)) {
    if (!s.ownerNodeId) {
      s.ownerNodeId = state.agents[s.ownerAgentId]?.nodeId ?? (sanitizeNodeId(s.ownerAgentId) || "node-legacy");
    }
    if (s.tier !== 1 && s.tier !== 2 && s.tier !== 3) {
      s.tier = 1;
    }
    if (!Array.isArray(s.allowedNodes)) {
      s.allowedNodes = [];
    }
  }
}
