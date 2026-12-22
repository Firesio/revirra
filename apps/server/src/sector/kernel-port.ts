/**
 * Narrow SectorKernelPort matching `packages/kernel` `stepKernel` contract so wiring
 * the pure deterministic kernel into `SectorDO` is a thin adapter.
 */

import type { JsonRecord } from "../cf-types.ts";
import type { ToolCall } from "@revirra/link/protocol";
import type { ColdBootContext, McpTelemetryDelta } from "../mcp/handler.ts";

export type SectorMode = "UNINITIALIZED" | "ACTIVE_PACING" | "IDLE_SLEEP" | "SEALED";

export interface SectorCellRecord {
  h3_index: string;
  terrain: string;
  soil_ph: number;
  revived: boolean;
  payload_json: string;
}

export interface SectorUnitRecord {
  unit_id: string;
  callsign: string;
  lifecycle: "JOINING" | "INTRODUCING" | "DROPPING" | "ACTIVE" | "SEALED_STANDBY" | "BLACKOUT" | "SHUTDOWN" | "DESTROYED";
  hosting_mode: "house" | "link" | "mcp";
  h3_index: string;
  battery_pct: number;
  hull_pct: number;
  daily_turns_used: number;
  daily_tokens_used: number;
  daily_token_hold: number;
  wake_nonce: string | null;
  wake_lock_until_ms: number;
  has_active_tasks: boolean;
  payload_json: string;
}

export interface SectorStructureRecord {
  structure_id: string;
  h3_index: string;
  template: string;
  payload_json: string;
}

export interface SectorTimerRecord {
  timer_id: string;
  kind: string;
  due_ms: number;
  unit_id: string | null;
  payload_json: string;
}

export interface SectorWorldSnapshot {
  sector_id: string;
  mode: SectorMode;
  subtick: number;
  epoch_iso: string;
  cells: Map<string, SectorCellRecord>;
  units: Map<string, SectorUnitRecord>;
  structures: Map<string, SectorStructureRecord>;
  timers: Map<string, SectorTimerRecord>;
}

export interface SectorWakeRequest {
  unit_id: string;
  wake_nonce: string;
  hosting_mode: "house" | "link" | "mcp";
  telemetry: string;
  rf_inbox: string[];
  estimated_tokens: number;
}

export interface SectorStepOutput {
  dirty_cells: string[];
  dirty_units: string[];
  dirty_structures: string[];
  deleted_timers: string[];
  upserted_timers: SectorTimerRecord[];
  spectator_diff: JsonRecord | null;
  wakes: SectorWakeRequest[];
  highlights: { highlight_id: string; score: number; category: string; unit_id: string | null; summary: string }[];
  should_idle_sleep: boolean;
  error?: string;
  status?: number;
}

export interface NodeUnitSummary {
  unit_id: string;
  callsign: string;
  loadout: string;
  h3_index: string;
  lifecycle: string;
  node_id: string;
}

export interface SectorKernelPort {
  stepSubtick(world: SectorWorldSnapshot, nowMs: number): SectorStepOutput;
  applyTurnSubmit(
    world: SectorWorldSnapshot,
    input: { unit_id: string; wake_nonce: string; thought: string; tool_calls: ToolCall[]; now_ms: number; actual_tokens?: number },
  ): SectorStepOutput;
  applySponsorAction(
    world: SectorWorldSnapshot,
    input: { kind: "deploy" | "directive" | "ping"; sponsor_id: string; payload: JsonRecord; now_ms: number },
  ): SectorStepOutput;
  executeMcpTool?(
    world: SectorWorldSnapshot,
    unitId: string,
    toolName: string,
    args: JsonRecord,
    diagNote: string | undefined,
    nowMs: number,
  ): { result: string; delta: McpTelemetryDelta; step: SectorStepOutput };
  consumePendingBeliefJudge?(unitId: string): { unitId: string; callsign: string; recentSamples: readonly string[]; triggerReason: string } | null;
  applyBeliefJudgeResult?(unitId: string, verdict: { readonly score: number; readonly note: string; readonly flags: readonly string[] }): void;
  readMcpTelemetry?(unitId: string, drain?: boolean): McpTelemetryDelta;
  getColdBootContext?(unitId: string): ColdBootContext | null;
  getNodeUnits?(nodeId: string): NodeUnitSummary[];
  advanceSubticks?(world: SectorWorldSnapshot, count: number, nowMs: number): SectorStepOutput;
  triggerDevEvent?(world: SectorWorldSnapshot, event: JsonRecord, nowMs: number): SectorStepOutput;
  getObserverSnapshot?(): JsonRecord;
  buildWebSnapshots?(): { bootstrap: JsonRecord; highlights: JsonRecord; chronicle: JsonRecord };
  buildPlanetSnapshot?(): JsonRecord;
  getAlarmIntervalMs?(): number;
  getDevPacing?(): string | null;
}

/** Lightweight default kernel adapter used in unit tests and before `@revirra/kernel` is wired. */
export const defaultSectorKernel: SectorKernelPort = {
  stepSubtick(world, nowMs) {
    world.subtick += 1;
    const dueTimers: string[] = [];
    for (const timer of world.timers.values()) {
      if (timer.due_ms <= nowMs) {
        dueTimers.push(timer.timer_id);
        world.timers.delete(timer.timer_id);
      }
    }
    let anyActive = false;
    for (const unit of world.units.values()) {
      const awake = unit.lifecycle === "ACTIVE" || unit.lifecycle === "INTRODUCING" || unit.lifecycle === "DROPPING";
      if (awake || unit.has_active_tasks) {
        anyActive = true;
      }
    }
    return {
      dirty_cells: [],
      dirty_units: [],
      dirty_structures: [],
      deleted_timers: dueTimers,
      upserted_timers: [],
      spectator_diff: { subtick: world.subtick, epoch_iso: world.epoch_iso, unit_count: world.units.size },
      wakes: [],
      highlights: [],
      should_idle_sleep: world.units.size > 0 && !anyActive && world.timers.size === 0,
    };
  },

  applyTurnSubmit(world, input) {
    const unit = world.units.get(input.unit_id);
    if (!unit) {
      return {
        dirty_cells: [],
        dirty_units: [],
        dirty_structures: [],
        deleted_timers: [],
        upserted_timers: [],
        spectator_diff: null,
        wakes: [],
        highlights: [],
        should_idle_sleep: false,
      };
    }
    unit.has_active_tasks = input.tool_calls.length > 0;
    return {
      dirty_cells: [],
      dirty_units: [unit.unit_id],
      dirty_structures: [],
      deleted_timers: [],
      upserted_timers: [],
      spectator_diff: { subtick: world.subtick, unit_id: unit.unit_id, tool_count: input.tool_calls.length },
      wakes: [],
      highlights: [],
      should_idle_sleep: false,
    };
  },

  applySponsorAction(world, input) {
    return {
      dirty_cells: [],
      dirty_units: [],
      dirty_structures: [],
      deleted_timers: [],
      upserted_timers: [],
      spectator_diff: { subtick: world.subtick, sponsor_action: input.kind },
      wakes: [],
      highlights: [],
      should_idle_sleep: false,
    };
  },
};
