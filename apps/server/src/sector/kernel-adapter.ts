/**
 * Stateful wrapper around the pure `@revirra/kernel` for one sector: fog of war per chassis,
 * hardware tool dispatch, sponsor signals, observer logs and web projections.
 */

import {
  DEFAULT_CATALOGUE,
  createInitialWorld,
  stepKernel,
  withWorldDefaults,
  type AgentUnit,
  type CatalogueData,
  type HexCell,
  type KernelEnvelope,
  type StepResult,
  type WorldState,
} from "@revirra/kernel";
import type { JsonRecord } from "../cf-types.ts";
import type { McpTelemetryDelta } from "../mcp/types.ts";
import { readString } from "../util.ts";
import { SUBTICK_INTERVAL_MS } from "./alarm-mux.ts";
import { applyBeliefSignalAndShadowMute } from "./belief-monitor.ts";
import { buildNodeOverview, prepareChassis, summarizeChassis, type DeployError } from "./chassis.ts";
import { getDevPacingProfile, parseDevPacingMode, stepRealtimeMcpTask, type DevPacingMode } from "./dev-pacing.ts";
import type { SnapshotEnvelope } from "./kernel-snapshot.ts";
import { translateMcpToolCall } from "./mcp-tool-bridge.ts";
import { NodeFog } from "./node-fog.ts";
import { parseObserverLog, recordOutcomes, recordThought, recordTransmissions, stringsOf, type ObserverLog } from "./observer-log.ts";
import { buildObserverSnapshot } from "./observer-snapshot.ts";
import { mergeEffects, noEffects, type ChassisBriefing, type NodeOverview, type SectorEffects } from "./sector-types.ts";
import { buildSponsorEnvelope, resolveOwnedUnit, type OwnedUnitResult } from "./sponsor-actions.ts";
import { DeliveryMemo, buildRosterStatus, buildUnitOrdersText, deliverTelemetry, epochMinToIso } from "./telemetry.ts";
import { describeAction } from "./viewer-text.ts";
import { buildWebChronicle, buildWebHighlights } from "./web-highlights-projector.ts";
import { buildPlanetOverview } from "./web-planet-projector.ts";
import { CellPatchFeed, buildWebBootstrap, buildWebSubtickDiff } from "./web-snapshot-projector.ts";
import { buildWorldEvent } from "./world-events.ts";

const ENDED_EVENT_RETENTION_MIN = 1440;

export interface SectorKernelConfig {
  sectorId: string;
  seed: number;
  cells: readonly HexCell[];
  landingCorridorH3: string;
  catalogue?: CatalogueData;
  startRealTimeMs?: number;
  windDirectionDeg?: number;
  windSpeedMs?: number;
}

export type DeployOutcome =
  | { ok: true; unitId: string; callsign: string; effects: SectorEffects }
  | { ok: false; error: DeployError; status: 400 | 409 };

export type SignalOutcome =
  | { ok: true; unitId: string; effects: SectorEffects }
  | Extract<OwnedUnitResult, { ok: false }>;

export interface ToolOutcome {
  result: string;
  delta: McpTelemetryDelta;
  effects: SectorEffects;
}

const NO_CARRIER: McpTelemetryDelta = { telemetry: "[CARRIER: UNKNOWN_UNIT]", rf_messages: [] };

/** Nothing left to simulate for this chassis until somebody contacts the sector again. */
function isDormant(unit: AgentUnit): boolean {
  if (unit.lifecycleState === "DESTROYED") return true;
  return unit.uplinkLost && unit.taskQueue.length === 0 && unit.lifecycleState !== "ACTIVE";
}

function formatToolResult(toolName: string, res: StepResult): string {
  const outcome = res.commandResults[0];
  if (outcome?.ok) return outcome.summary ?? `[CMD_ACCEPTED] ${toolName}`;
  const message = outcome?.fault?.message ?? "rejected";
  return message.startsWith("[") ? message : `[${outcome?.fault?.code ?? "CMD_REJECTED"}] ${message}`;
}

export class SectorKernel {
  private readonly catalogue: CatalogueData;
  private readonly memo = new DeliveryMemo();
  private readonly cellPatches = new CellPatchFeed();
  private fog = new NodeFog();
  private readonly observerLog: ObserverLog = { thoughts: [], transmissions: [], commandOutcomes: [] };
  private kernelState: WorldState;
  private devPacingMode: DevPacingMode | null = null;

  constructor(config: SectorKernelConfig) {
    this.catalogue = config.catalogue ?? DEFAULT_CATALOGUE;
    this.kernelState = createInitialWorld({
      sectorId: config.sectorId,
      seed: config.seed,
      startRealTimeMs: config.startRealTimeMs ?? 0,
      windDirectionDeg: config.windDirectionDeg,
      windSpeedMs: config.windSpeedMs,
      cells: config.cells,
      landingCorridorH3: config.landingCorridorH3,
      agents: [],
    });
  }

  static fromSnapshot(envelope: SnapshotEnvelope, catalogue: CatalogueData = DEFAULT_CATALOGUE): SectorKernel {
    const kernel = new SectorKernel({ sectorId: envelope.kernelState.sectorId, seed: 1, cells: [], landingCorridorH3: "", catalogue });
    kernel.kernelState = withWorldDefaults(envelope.kernelState);
    kernel.fog = NodeFog.restore(envelope.discovered, kernel.kernelState);
    Object.assign(kernel.observerLog, parseObserverLog(envelope.observerLog));
    kernel.setDevPacing(parseDevPacingMode(envelope.devPacingMode));
    return kernel;
  }

  get state(): WorldState { return this.kernelState; }
  get epochIso(): string { return epochMinToIso(this.kernelState.clock.epochMin); }
  setDevPacing(mode: DevPacingMode | null): void { this.devPacingMode = mode; }
  getDevPacing(): DevPacingMode | null { return this.devPacingMode; }
  getAlarmIntervalMs(): number { return getDevPacingProfile(this.devPacingMode)?.alarmMs ?? SUBTICK_INTERVAL_MS; }

  snapshotEnvelope(): SnapshotEnvelope {
    return { kernelState: this.kernelState, discovered: this.fog.toRecord(), observerLog: this.observerLog, devPacingMode: this.devPacingMode };
  }

  private reveal(unitId: string, cells: readonly string[]): void {
    const nodeId = this.kernelState.agents[unitId]?.nodeId;
    if (nodeId) this.fog.reveal(nodeId, cells);
  }

  private apply(envelope: KernelEnvelope): SectorEffects {
    return this.absorb(stepKernel(this.kernelState, envelope, this.catalogue));
  }

  private absorb(res: StepResult): SectorEffects {
    const published = new Set(this.kernelState.recentHighlights.map((h) => h.eventId));
    this.kernelState = res.state;
    const cutoff = res.state.clock.epochMin - ENDED_EVENT_RETENTION_MIN;
    res.state.activeEvents = res.state.activeEvents.filter((e) => !e.endedEmitted || e.endsAtEpochMin > cutoff);
    const highlights = res.state.recentHighlights
      .filter((h) => !published.has(h.eventId))
      .map((h) => ({ highlight_id: h.eventId, score: h.score, category: h.category, unit_id: h.agentIds[0] ?? null, summary: h.summary }));
    for (const agent of Object.values(res.state.agents)) this.fog.reveal(agent.nodeId, [agent.h3Index]);
    return { highlights, idle: res.state.timers.length === 0 && Object.values(res.state.agents).every(isDormant) };
  }

  /** Live update for connected spectators; only built when somebody is watching. */
  buildSpectatorDiff(nowMs: number): JsonRecord {
    return buildWebSubtickDiff(this.kernelState, this.observerLog, this.fog.union(), this.cellPatches, nowMs);
  }

  stepSubtick(nowMs: number): SectorEffects {
    const deltaRealSec = getDevPacingProfile(this.devPacingMode)?.deltaRealSec ?? 15;
    return this.apply({ type: "SUBTICK", nowMs, deltaRealSec });
  }

  advanceSubticks(count: number, nowMs: number): SectorEffects {
    const steps = Math.max(1, Math.min(200, Math.floor(count)));
    let effects = this.stepSubtick(nowMs);
    for (let i = 1; i < steps; i += 1) effects = mergeEffects(effects, this.stepSubtick(nowMs + i * SUBTICK_INTERVAL_MS));
    return effects;
  }

  /** The owner's agent or console spoke: every chassis on the node stays linked. */
  heartbeat(nodeId: string, nowMs: number): SectorEffects {
    return this.apply({ type: "CLIENT_HEARTBEAT", nodeId, nowMs });
  }

  deploy(sponsorId: string, payload: JsonRecord, nowMs: number): DeployOutcome {
    const result = prepareChassis(this.kernelState, this.catalogue, sponsorId, payload);
    if (!result.ok) return result;
    const { agentId, callsign, h3Index, nodeId } = result.agent;
    const effects = this.apply({ type: "DEPLOY_UNIT", agent: result.agent, nowMs });
    this.fog.reveal(nodeId, this.kernelState.cells[h3Index]?.neighbors ?? []);
    return { ok: true, unitId: agentId, callsign, effects };
  }

  ownedChassis(sponsorId: string, requested: string | undefined): OwnedUnitResult {
    return resolveOwnedUnit(this.kernelState, sponsorId, requested);
  }

  signal(kind: "directive" | "ping", sponsorId: string, payload: JsonRecord, nowMs: number): SignalOutcome {
    const owned = this.ownedChassis(sponsorId, readString(payload, "unit_id"));
    if (!owned.ok) return owned;
    const envelope = buildSponsorEnvelope(this.kernelState, { kind, unitId: owned.unitId, sponsorId, payload, nowMs });
    return { ok: true, unitId: owned.unitId, effects: this.apply(envelope) };
  }

  executeTool(unitId: string, toolName: string, args: JsonRecord, diagNote: string | undefined, nowMs: number): ToolOutcome {
    const agent = this.kernelState.agents[unitId];
    if (!agent) return { result: "[CMD_REJECTED] unknown unit", delta: NO_CARRIER, effects: noEffects() };
    if (diagNote) recordThought(this.observerLog, this.kernelState.clock, agent, toolName, diagNote);
    const mapped = translateMcpToolCall(toolName, args, this.kernelState, agent);
    if (!mapped || "reply" in mapped) {
      const result = mapped?.reply ?? `[CMD_REJECTED] invalid arguments for ${toolName}`;
      return { result, delta: this.readTelemetry(unitId), effects: noEffects() };
    }
    const res = stepKernel(this.kernelState, { type: "COMMAND_BATCH", agentId: unitId, nowMs, toolCalls: [mapped] }, this.catalogue);
    this.updateBeliefAndShadowMute(unitId, toolName, args, diagNote, res);
    let effects = this.absorb(res);
    this.recordCommandSideEffects(unitId, res, describeAction(mapped, this.kernelState, this.fog.union()) ?? "");
    if (res.commandResults[0]?.ok) effects = this.stepRealtime(unitId, nowMs, effects);
    return { result: formatToolResult(toolName, res), delta: this.readTelemetry(unitId), effects };
  }

  /** Localhost `realtime` pacing only: finish queued work inside the same call. */
  private stepRealtime(unitId: string, nowMs: number, effects: SectorEffects): SectorEffects {
    const profile = getDevPacingProfile(this.devPacingMode);
    const stepped = profile ? stepRealtimeMcpTask(this.kernelState, unitId, this.catalogue, nowMs, profile) : null;
    if (!stepped) return effects;
    return mergeEffects(effects, this.absorb(stepped));
  }

  /** Hands over everything the agent has not been shown yet. */
  readTelemetry(unitId: string): McpTelemetryDelta {
    const agent = this.kernelState.agents[unitId];
    if (!agent) return NO_CARRIER;
    return deliverTelemetry(this.kernelState, agent, this.catalogue, this.fog.knownTo(agent.nodeId), this.memo);
  }

  hasUnread(unitId: string): boolean {
    const agent = this.kernelState.agents[unitId];
    return agent !== undefined && this.memo.hasUnread(agent);
  }

  nodeOverview(nodeId: string): NodeOverview {
    return buildNodeOverview(this.kernelState, nodeId);
  }

  /** Roster entry. An agent that asks for it may have lost its context: its next reading is complete. */
  briefing(unitId: string): ChassisBriefing | null {
    const agent = this.kernelState.agents[unitId];
    if (!agent) return null;
    this.memo.forget(unitId);
    return { ...summarizeChassis(agent), ordersText: buildUnitOrdersText(agent), statusText: buildRosterStatus(this.kernelState, agent) };
  }

  /** Localhost world controls. Returns null for an unknown kind. */
  triggerWorldEvent(event: JsonRecord, nowMs: number): SectorEffects | null {
    const worldEvent = buildWorldEvent(this.kernelState.clock.epochMin, event, nowMs);
    if (!worldEvent) return null;
    this.kernelState.activeEvents.push(worldEvent);
    return this.stepSubtick(nowMs);
  }

  observerSnapshot(): JsonRecord { return buildObserverSnapshot(this.kernelState, this.observerLog); }
  buildPlanetSnapshot(): JsonRecord { return buildPlanetOverview(this.kernelState, this.observerLog); }

  buildWebSnapshots(): { bootstrap: JsonRecord; highlights: JsonRecord; chronicle: JsonRecord } {
    return { bootstrap: buildWebBootstrap(this.kernelState, this.observerLog, this.fog.union()), highlights: buildWebHighlights(this.kernelState, this.observerLog), chronicle: buildWebChronicle(this.kernelState, this.observerLog) };
  }

  private updateBeliefAndShadowMute(unitId: string, toolName: string, args: JsonRecord, diagNote: string | undefined, res: StepResult): void {
    const written = ["message", "content", "reason", "text"].map((key) => readString(args, key) ?? "");
    const text = [diagNote ?? "", ...written].filter((s) => s.length > 0).join(" | ");
    applyBeliefSignalAndShadowMute(this.observerLog, res.state.agents, unitId, { tool: toolName, text, ok: res.commandResults[0]?.ok !== false, subtick: res.state.clock.subtickCount });
  }

  private recordCommandSideEffects(unitId: string, res: StepResult, action: string): void {
    recordOutcomes(this.observerLog, unitId, res, action);
    for (const outcome of res.commandResults) {
      if (outcome.tool === "survey" && outcome.ok) this.reveal(unitId, stringsOf(outcome.data?.["scannedH3"]));
    }
    for (const ev of res.events) {
      if (ev.type !== "RF_TRANSMITTED") continue;
      const shared = stringsOf(ev.data?.["sharedH3"]);
      if (shared.length > 0) for (const receiver of stringsOf(ev.data?.["recipientIds"])) this.reveal(receiver, shared);
    }
    const agent = res.state.agents[unitId];
    if (agent) recordTransmissions(this.observerLog, agent, res);
  }
}
