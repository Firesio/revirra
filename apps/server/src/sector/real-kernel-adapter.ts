/**
 * Production `SectorKernelPort` adapter backed by the real pure `@revirra/kernel`
 * (`stepKernel`, `createInitialWorld`, `createAgentUnit`, `DEFAULT_CATALOGUE`).
 */

import {
  DEFAULT_CATALOGUE,
  createAgentUnit,
  createInitialWorld,
  projectAgentTelemetry,
  projectSpectatorDiff,
  stepKernel,
  type AgentUnit,
  type CatalogueData,
  type HexCell,
  type LoadoutId,
  type StepResult,
  type ToolCallInput,
  type WorldState,
} from "@revirra/kernel";
import type { ToolCall } from "@revirra/link/protocol";
import type { JsonRecord } from "../cf-types.ts";
import { readNumber, readString } from "../util.ts";
import type {
  SectorCellRecord,
  SectorKernelPort,
  SectorStepOutput,
  SectorUnitRecord,
  SectorWakeRequest,
  SectorWorldSnapshot,
} from "./kernel-port.ts";

export interface RealKernelAdapterConfig {
  sectorId: string;
  seed: number;
  cells: readonly HexCell[];
  landingCorridorH3: string;
  units: readonly {
    unitId: string;
    callsign: string;
    loadout: LoadoutId;
    hostingMode: "house" | "link" | "mcp";
    h3Index: string;
    sponsorTag: string;
  }[];
  catalogue?: CatalogueData;
  startRealTimeMs?: number;
}

function toKernelToolCall(call: ToolCall): ToolCallInput | null {
  const args = call.arguments;
  if (call.name === "survey") {
    const radius = readNumber(args, "radius");
    return radius !== undefined ? { tool: "survey", radius } : { tool: "survey" };
  }
  if (call.name === "navigate") {
    const targetH3 = readString(args, "target_h3") ?? readString(args, "targetH3");
    return targetH3 ? { tool: "navigate", targetH3 } : null;
  }
  if (call.name === "transmit") {
    const message = readString(args, "message");
    const channel = readString(args, "channel");
    if (!message) {
      return null;
    }
    return { tool: "transmit", message, scope: "local", ...(channel ? { channel } : {}) };
  }
  if (call.name === "nvram_log") {
    const content = readString(args, "content");
    return content !== undefined ? { tool: "nvram_log", mode: "append", content } : null;
  }
  if (call.name === "standby") {
    const mode = readString(args, "mode") === "sealed" ? "sealed" : "normal";
    return { tool: "standby", mode };
  }
  return null;
}

function toSectorCell(cell: HexCell): SectorCellRecord {
  const soilPh = Number((3.0 + cell.revivalMetrics.soilHealth * 3.8).toFixed(2));
  return {
    h3_index: cell.h3Index,
    terrain: cell.biome,
    soil_ph: soilPh,
    revived: cell.isGreenHex,
    payload_json: JSON.stringify({
      lat: cell.lat,
      lon: cell.lon,
      elevation_m: cell.elevationM,
      is_water: cell.isWater,
      fordable_ruin: cell.fordableRuin,
      poi: cell.poi?.type ?? null,
    }),
  };
}

function toSectorUnit(agent: AgentUnit): SectorUnitRecord {
  const hostingMode = agent.controlMode === "link_cli" ? "link" : agent.controlMode;
  return {
    unit_id: agent.agentId,
    callsign: agent.callsign,
    lifecycle: agent.lifecycleState,
    hosting_mode: hostingMode,
    h3_index: agent.h3Index,
    battery_pct: Number(((agent.chassis.batteryKwh / agent.chassis.batteryMaxKwh) * 100).toFixed(1)),
    hull_pct: Number(agent.chassis.hullPct.toFixed(1)),
    daily_turns_used: agent.uplinkQuota.turnsUsedToday,
    daily_tokens_used: agent.uplinkQuota.tokensUsedToday,
    daily_token_hold: agent.uplinkQuota.reservedTokens,
    wake_nonce: agent.wakeLock.nonce,
    wake_lock_until_ms: agent.wakeLock.inFlightUntilMs,
    has_active_tasks: agent.taskQueue.length > 0,
    payload_json: JSON.stringify({ loadout: agent.loadout, nvram_len: agent.nvramLog.length }),
  };
}

function epochMinToIso(epochMin: number): string {
  const baseMs = Date.UTC(2427, 3, 12, 8, 0, 0);
  return new Date(baseMs + epochMin * 60_000).toISOString();
}

export class RealSectorKernelAdapter implements SectorKernelPort {
  private readonly catalogue: CatalogueData;
  private kernelState: WorldState;

  constructor(config: RealKernelAdapterConfig) {
    this.catalogue = config.catalogue ?? DEFAULT_CATALOGUE;
    const agents = config.units.map((u, idx) =>
      createAgentUnit({
        agentId: u.unitId,
        serialNumber: `SN-MK1-${String(idx + 1).padStart(4, "0")}`,
        callsign: u.callsign,
        sponsorOperatorTag: u.sponsorTag,
        controlMode: u.hostingMode === "link" ? "link_cli" : u.hostingMode,
        modelId: "owner-model",
        loadout: u.loadout,
        h3Index: u.h3Index,
        orders: {
          hardConstraints: ["Preserve chassis; maintain battery margin in storms."],
          priorities: ["Survey sector corridor and coordinate clean recovery."],
        },
        catalogue: this.catalogue,
      }),
    );
    this.kernelState = createInitialWorld({
      sectorId: config.sectorId,
      seed: config.seed,
      startRealTimeMs: config.startRealTimeMs ?? 0,
      cells: config.cells,
      landingCorridorH3: config.landingCorridorH3,
      agents,
    });
  }

  get state(): WorldState {
    return this.kernelState;
  }

  initialSectorUnits(): SectorUnitRecord[] {
    return Object.values(this.kernelState.agents).map(toSectorUnit);
  }

  initialSectorCells(): SectorCellRecord[] {
    return Object.values(this.kernelState.cells).map(toSectorCell);
  }

  stepSubtick(world: SectorWorldSnapshot, nowMs: number): SectorStepOutput {
    const res = stepKernel(this.kernelState, { type: "SUBTICK", nowMs, deltaRealSec: 15 }, this.catalogue);
    return this.syncAndProject(world, res);
  }

  applyTurnSubmit(
    world: SectorWorldSnapshot,
    input: { unit_id: string; wake_nonce: string; thought: string; tool_calls: ToolCall[]; now_ms: number },
  ): SectorStepOutput {
    const mapped = input.tool_calls.map(toKernelToolCall).filter((c): c is ToolCallInput => c !== null);
    const agent = this.kernelState.agents[input.unit_id];
    const hasMatchingLock = agent && agent.wakeLock.nonce === input.wake_nonce;
    const envelope = hasMatchingLock
      ? ({
          type: "SUBMIT_TURN_RESULT",
          agentId: input.unit_id,
          wakeNonce: input.wake_nonce,
          nowMs: input.now_ms,
          thought: input.thought,
          toolCalls: mapped,
          tokensUsed: 120,
        } as const)
      : ({
          type: "COMMAND_BATCH",
          agentId: input.unit_id,
          nowMs: input.now_ms,
          toolCalls: mapped,
        } as const);
    const res = stepKernel(this.kernelState, envelope, this.catalogue);
    return this.syncAndProject(world, res);
  }

  applySponsorAction(
    world: SectorWorldSnapshot,
    input: { kind: "deploy" | "directive" | "ping"; sponsor_id: string; payload: JsonRecord; now_ms: number },
  ): SectorStepOutput {
    const unitId = readString(input.payload, "unit_id") ?? Object.keys(this.kernelState.agents)[0] ?? "";
    if (input.kind === "ping") {
      const targetH3 = readString(input.payload, "target_h3") ?? this.kernelState.landingCorridorH3;
      const note = readString(input.payload, "note") ?? "Orbital survey ping";
      const res = stepKernel(
        this.kernelState,
        { type: "ORBITAL_PING", agentId: unitId, targetH3, note, nowMs: input.now_ms },
        this.catalogue,
      );
      return this.syncAndProject(world, res);
    }
    const text = readString(input.payload, "text") ?? "Review local survey data.";
    const res = stepKernel(
      this.kernelState,
      {
        type: "SPONSOR_DIRECTIVE",
        agentId: unitId,
        directiveId: `dir_${input.now_ms}`,
        sponsorOperatorTag: input.sponsor_id,
        text,
        lightDelayMin: 20,
        nowMs: input.now_ms,
      },
      this.catalogue,
    );
    return this.syncAndProject(world, res);
  }

  private syncDirtyEntities(world: SectorWorldSnapshot, state: WorldState): void {
    world.subtick = state.clock.subtickCount;
    world.epoch_iso = epochMinToIso(state.clock.epochMin);
    for (const h3 of state.dirtyCells) {
      const cell = state.cells[h3];
      if (cell) {
        world.cells.set(h3, toSectorCell(cell));
      }
    }
    for (const agentId of state.dirtyAgents) {
      const agent = state.agents[agentId];
      if (agent) {
        world.units.set(agentId, toSectorUnit(agent));
      }
    }
  }

  private syncAndProject(world: SectorWorldSnapshot, res: StepResult): SectorStepOutput {
    this.kernelState = res.state;
    this.syncDirtyEntities(world, res.state);
    const recent = res.state.recentHighlights.slice(-5);
    const diff = projectSpectatorDiff(res.state, res.events, recent);
    const highlights = recent.map((h) => ({
      highlight_id: h.eventId,
      score: h.score,
      category: h.category,
      unit_id: h.agentIds[0] ?? null,
      summary: h.summary,
    }));
    const allAsleep = Object.values(res.state.agents).every(
      (a) => (a.lifecycleState === "BLACKOUT" || a.lifecycleState === "SEALED_STANDBY") && a.taskQueue.length === 0,
    );
    return {
      dirty_cells: [...res.state.dirtyCells],
      dirty_units: [...res.state.dirtyAgents],
      dirty_structures: [...res.state.dirtyStructures],
      deleted_timers: [],
      upserted_timers: [],
      spectator_diff: {
        subtick: diff.subtickCount,
        epoch_min: diff.epochMin,
        explored_hex_count: diff.exploredHexCount,
        green_hex_count: diff.greenHexCount,
        rf_count: diff.rfTransmissions.length,
      },
      wakes: this.projectWakes(res),
      highlights,
      should_idle_sleep: Object.keys(res.state.agents).length > 0 && allAsleep && res.state.timers.length === 0,
    };
  }

  private projectWakes(res: StepResult): SectorWakeRequest[] {
    const out: SectorWakeRequest[] = [];
    for (const decision of res.wakes) {
      const agent = res.state.agents[decision.agentId];
      const view = agent ? projectAgentTelemetry(res.state, agent.agentId, this.catalogue) : null;
      if (!agent || !view) {
        continue;
      }
      const telemetryText = `${view.callsign} @ ${view.location.coordinates} · pH ${view.location.soilPh} · power ${view.batteryPct}% (${view.batteryKwh} kWh) · wind ${view.location.windVector}`;
      out.push({
        unit_id: agent.agentId,
        wake_nonce: decision.wakeNonce,
        hosting_mode: agent.controlMode === "link_cli" ? "link" : agent.controlMode,
        telemetry: telemetryText,
        rf_inbox: [...view.untrustedRfBlocks, ...view.untrustedDirectiveBlocks],
        estimated_tokens: decision.reservedTokens,
      });
    }
    return out;
  }
}
