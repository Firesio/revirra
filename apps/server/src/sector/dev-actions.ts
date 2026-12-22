/**
 * Helper for spawning a new autonomous MK-I unit via `/api/sponsor/deploy` (or localhost dev bypass)
 * without inflating `real-kernel-adapter.ts` past the 400-line ESLint limit.
 */

import { createAgentUnit, sanitizeNodeId, type AgentUnit, type CatalogueData, type LoadoutId, type WorldState } from "@revirra/kernel";
import type { ToolCall } from "@revirra/link/protocol";
import type { JsonRecord } from "../cf-types.ts";
import { readString } from "../util.ts";
import { DEFAULT_HOUSE_MODEL } from "../runner/ai-gateway.ts";
import { applyBeliefSignalAndShadowMute } from "./belief-monitor.ts";
import type { SectorWorldSnapshot } from "./kernel-port.ts";
import { toSectorUnit } from "./real-kernel-mappers.ts";
import type { ObserverLog } from "./real-kernel-telemetry.ts";

export const MAX_UNITS_PER_SPONSOR = 4;

const VALID_LOADOUTS: ReadonlySet<string> = new Set(["EXTRACTOR", "HAULER", "BUILDER", "SURVEYOR"]);

export type SpawnSponsorResult =
  | { ok: true; agent: AgentUnit }
  | { ok: false; error: "sponsor_unit_limit_reached"; nodeId: string; activeUnits: number; maxUnits: number };

function pickLoadout(raw: string | undefined): LoadoutId {
  if (raw && VALID_LOADOUTS.has(raw)) {
    if (raw === "EXTRACTOR" || raw === "HAULER" || raw === "BUILDER" || raw === "SURVEYOR") {
      return raw;
    }
  }
  return "EXTRACTOR";
}

function findLandingHex(state: WorldState, preferred?: string): string {
  const prefCell = preferred ? state.cells[preferred] : undefined;
  if (prefCell && !prefCell.isWater) return prefCell.h3Index;
  const homeCell = state.cells[state.landingCorridorH3];
  if (homeCell && !homeCell.isWater) return homeCell.h3Index;
  const firstLand = Object.values(state.cells).find((c) => !c.isWater);
  return firstLand?.h3Index ?? state.landingCorridorH3;
}

function countActiveNodeUnits(state: WorldState, nodeId: string): number {
  return Object.values(state.agents).filter((a) => a.nodeId === nodeId && a.lifecycleState !== "DESTROYED").length;
}

export function spawnSponsorUnit(
  state: WorldState,
  catalogue: CatalogueData,
  sponsorId: string,
  payload: JsonRecord,
): SpawnSponsorResult {
  const nodeId = sanitizeNodeId(sponsorId) || "node-local";
  const activeUnits = countActiveNodeUnits(state, nodeId);
  if (activeUnits >= MAX_UNITS_PER_SPONSOR) {
    return { ok: false, error: "sponsor_unit_limit_reached", nodeId, activeUnits, maxUnits: MAX_UNITS_PER_SPONSOR };
  }
  const nextNum = Object.keys(state.agents).length + 1;
  const suffix = String(nextNum).padStart(2, "0");
  const loadout = pickLoadout(readString(payload, "loadout"));
  const unitId = `unit-${suffix}`;
  const rawMode = readString(payload, "hosting_mode");
  const controlMode = rawMode === "house" ? "house" : rawMode === "link" ? "link_cli" : "mcp";
  const modelId = rawMode === "house" ? `house:${DEFAULT_HOUSE_MODEL}` : rawMode === "link" ? "link:external" : "mcp:external";
  const agent = createAgentUnit({
    agentId: unitId,
    nodeId,
    serialNumber: `OF-MK1-${String(100 + nextNum)}`,
    callsign: readString(payload, "callsign") ?? `${loadout.slice(0, 5)}-${suffix}`,
    sponsorOperatorTag: `Operator ${sponsorId}`,
    controlMode,
    modelId,
    loadout,
    h3Index: findLandingHex(state, readString(payload, "h3_index")),
    catalogue,
    orders: {
      hardConstraints: [readString(payload, "rank0") ?? "Preserve chassis integrity; halt exposed ops below 15% battery."],
      priorities: [readString(payload, "rank1") ?? "Recover clean power parts and revive soil ecosystems."],
    },
  });
  if (controlMode !== "mcp") agent.pendingWakeTriggers.push("W1_BOOT_OR_TOUCHDOWN");
  state.agents[unitId] = agent;
  state.dirtyAgents.push(unitId);
  return { ok: true, agent };
}

export function applySetHostingMode(
  state: WorldState,
  world: SectorWorldSnapshot,
  event: JsonRecord,
): string[] {
  const rawMode = readString(event, "hosting_mode");
  if (rawMode !== "house" && rawMode !== "link" && rawMode !== "mcp") return [];
  const controlMode = rawMode === "link" ? "link_cli" : rawMode;
  const customModel = readString(event, "model_id");
  const defaultModel = rawMode === "house" ? `house:${DEFAULT_HOUSE_MODEL}` : rawMode === "link" ? "link:external" : "mcp:external";
  const targetId = readString(event, "unit_id");
  const targets = targetId ? (state.agents[targetId] ? [state.agents[targetId]] : []) : Object.values(state.agents);
  const dirty: string[] = [];
  for (const agent of targets) {
    agent.controlMode = controlMode;
    agent.modelId = customModel ?? defaultModel;
    if (agent.wakeLock.nonce === null || agent.wakeLock.inFlightUntilMs <= Date.now()) {
      agent.wakeLock = { nonce: null, inFlightUntilMs: 0, reservedTokens: 0 };
    }
    agent.lastWakeMs = 0;
    if (controlMode === "mcp") {
      agent.pendingWakeTriggers = [];
    } else if (!agent.pendingWakeTriggers.includes("W1_BOOT_OR_TOUCHDOWN")) {
      agent.pendingWakeTriggers.push("W1_BOOT_OR_TOUCHDOWN");
    }
    world.units.set(agent.agentId, toSectorUnit(agent));
    dirty.push(agent.agentId);
  }
  return dirty;
}

function firstDiagNote(toolCalls: readonly ToolCall[]): string {
  for (const call of toolCalls) {
    const val = readString(call.arguments, "diag_note");
    if (val && val.trim().length > 0) return val.trim();
  }
  return "";
}

function collectTurnBeliefText(note: string, toolCalls: readonly ToolCall[]): string {
  const parts: string[] = note.length > 0 ? [note] : [];
  for (const call of toolCalls) {
    for (const key of ["message", "content", "reason"] as const) {
      const val = readString(call.arguments, key);
      if (val && val.trim().length > 0) parts.push(val.trim());
    }
  }
  return parts.join(" | ");
}

export function recordTurnThoughtsAndBelief(
  state: WorldState,
  observerLog: ObserverLog,
  unitId: string,
  thought: string,
  toolCalls: readonly ToolCall[],
  ok: boolean,
  maxThoughts: number,
): void {
  const agent = state.agents[unitId];
  if (!agent) return;
  const trimmed = thought.trim();
  const note = trimmed.length > 0 ? trimmed : firstDiagNote(toolCalls);
  if (note.length > 0) {
    observerLog.thoughts.push({
      subtick: state.clock.subtickCount,
      epochMin: state.clock.epochMin,
      unitId,
      callsign: agent.callsign,
      tool: toolCalls[0]?.name ?? "turn",
      diagNote: note.slice(0, 180),
    });
    if (observerLog.thoughts.length > maxThoughts) {
      observerLog.thoughts.splice(0, observerLog.thoughts.length - maxThoughts);
    }
  }
  const combined = collectTurnBeliefText(note, toolCalls);
  const primaryTool = toolCalls.some((c) => c.name === "transmit") ? "transmit" : (toolCalls[0]?.name ?? "turn");
  applyBeliefSignalAndShadowMute(observerLog, state.agents, unitId, {
    tool: primaryTool,
    text: combined,
    ok,
    subtick: state.clock.subtickCount,
  });
}
