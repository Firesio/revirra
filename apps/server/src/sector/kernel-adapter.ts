/**
 * Stateful wrapper around the pure `@revirra/kernel` for one sector: fog of war per chassis,
 * hardware tool dispatch, sponsor signals, observer logs and web projections.
 */

import {
  DEFAULT_CATALOGUE,
  createInitialWorld,
  stepKernel,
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
import { buildNodeOverview, deployChassis, summarizeChassis, type DeployError } from "./chassis.ts";
import { getDevPacingProfile, parseDevPacingMode, stepRealtimeMcpTask, type DevPacingMode } from "./dev-pacing.ts";
import { parseDiscoveredMap, parseObserverLog, type SnapshotEnvelope } from "./kernel-snapshot.ts";
import { translateMcpToolCall } from "./mcp-tool-bridge.ts";
import { getUnitDiscoveredSet, mergeNodeDiscovered, syncAllNodesFog } from "./node-fog.ts";
import { mergeEffects, noEffects, type ChassisBriefing, type NodeOverview, type SectorEffects } from "./sector-types.ts";
import { buildSponsorEnvelope, resolveOwnedUnit, type OwnedUnitResult } from "./sponsor-actions.ts";
import { buildMcpTelemetryDelta, buildObserverSnapshot, buildUnitOrdersText, epochMinToIso, type ObserverLog } from "./telemetry.ts";
import { buildPlanetOverview } from "./web-planet-projector.ts";
import { buildWebBootstrap, buildWebChronicle, buildWebHighlights, buildWebSubtickDiff } from "./web-snapshot-projector.ts";
import { buildWorldEvent } from "./world-events.ts";

const MAX_OBSERVER_THOUGHTS = 120;
const MAX_OBSERVER_TX = 120;
const MAX_OBSERVER_OUTCOMES = 200;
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

const NO_CARRIER: McpTelemetryDelta = { telemetry: "[CARRIER: UNKNOWN_UNIT]", rf_messages: [], pending_count: 0 };

function formatToolResult(toolName: string, res: StepResult): string {
  const outcome = res.commandResults[0];
  if (outcome?.ok) return outcome.summary ?? `[CMD_ACCEPTED] ${toolName}`;
  const message = outcome?.fault?.message ?? "rejected";
  return message.startsWith("[") ? message : `[${outcome?.fault?.code ?? "CMD_REJECTED"}] ${message}`;
}

export class SectorKernel {
  private readonly catalogue: CatalogueData;
  private readonly discoveredByUnit = new Map<string, Set<string>>();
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
    kernel.kernelState = envelope.kernelState;
    for (const [unitId, set] of parseDiscoveredMap(envelope.discovered)) kernel.discoveredByUnit.set(unitId, set);
    syncAllNodesFog(kernel.discoveredByUnit, kernel.kernelState);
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
    const discovered: Record<string, string[]> = {};
    for (const [unitId, set] of this.discoveredByUnit.entries()) discovered[unitId] = Array.from(set);
    return { kernelState: this.kernelState, discovered, observerLog: this.observerLog, devPacingMode: this.devPacingMode };
  }

  private recordDiscovered(unitId: string, h3List: readonly string[]): void {
    mergeNodeDiscovered(this.discoveredByUnit, this.kernelState, unitId, h3List);
  }

  private discoveredSet(unitId: string): Set<string> {
    return getUnitDiscoveredSet(this.discoveredByUnit, this.kernelState, unitId);
  }

  private discoveredUnion(): Set<string> {
    const out = new Set<string>();
    for (const set of this.discoveredByUnit.values()) for (const h3 of set) out.add(h3);
    return out;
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
    const allAsleep = Object.values(res.state.agents).every((a) => (a.lifecycleState === "BLACKOUT" || a.lifecycleState === "SEALED_STANDBY") && a.taskQueue.length === 0);
    return { spectatorDiff: this.spectatorDiff(), highlights, idle: allAsleep && res.state.timers.length === 0 };
  }

  private spectatorDiff(): JsonRecord {
    return buildWebSubtickDiff(this.kernelState, this.observerLog, this.discoveredUnion());
  }

  stepSubtick(nowMs: number): SectorEffects {
    const deltaRealSec = getDevPacingProfile(this.devPacingMode)?.deltaRealSec ?? 15;
    const res = stepKernel(this.kernelState, { type: "SUBTICK", nowMs, deltaRealSec }, this.catalogue);
    for (const agent of Object.values(res.state.agents)) this.recordDiscovered(agent.agentId, [agent.h3Index]);
    return this.absorb(res);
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
    const result = deployChassis(this.kernelState, this.catalogue, sponsorId, payload);
    if (!result.ok) return result;
    const { agentId, callsign, h3Index, nodeId } = result.agent;
    this.recordDiscovered(agentId, [h3Index, ...(this.kernelState.cells[h3Index]?.neighbors ?? [])]);
    return { ok: true, unitId: agentId, callsign, effects: this.heartbeat(nodeId, nowMs) };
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
    if (diagNote) this.recordThought(agent, toolName, diagNote);
    const mapped = translateMcpToolCall(toolName, args, this.kernelState, agent);
    if (!mapped) {
      const listing = toolName === "standing_order";
      const result = listing ? `[CMD_DONE] standing_orders=${String(agent.standingOrders.length)}` : `[CMD_REJECTED] invalid arguments for ${toolName}`;
      return { result, delta: this.readTelemetry(unitId, false), effects: noEffects() };
    }
    const res = stepKernel(this.kernelState, { type: "COMMAND_BATCH", agentId: unitId, nowMs, toolCalls: [mapped] }, this.catalogue);
    this.updateBeliefAndShadowMute(unitId, toolName, args, diagNote, res);
    let effects = this.absorb(res);
    this.recordCommandSideEffects(unitId, res);
    if (res.commandResults[0]?.ok) effects = this.stepRealtime(unitId, nowMs, effects);
    return { result: formatToolResult(toolName, res), delta: this.readTelemetry(unitId, true), effects };
  }

  /** Localhost `realtime` pacing only: finish queued work inside the same call. */
  private stepRealtime(unitId: string, nowMs: number, effects: SectorEffects): SectorEffects {
    const profile = getDevPacingProfile(this.devPacingMode);
    const stepped = profile ? stepRealtimeMcpTask(this.kernelState, unitId, this.catalogue, nowMs, profile) : null;
    if (!stepped) return effects;
    for (const a of Object.values(stepped.state.agents)) this.recordDiscovered(a.agentId, [a.h3Index]);
    this.recordCommandSideEffects(unitId, stepped);
    return mergeEffects(effects, this.absorb(stepped));
  }

  readTelemetry(unitId: string, drain: boolean): McpTelemetryDelta {
    const agent = this.kernelState.agents[unitId];
    if (!agent) return NO_CARRIER;
    return buildMcpTelemetryDelta(this.kernelState, agent, this.catalogue, this.discoveredSet(unitId), drain);
  }

  nodeOverview(nodeId: string): NodeOverview {
    return buildNodeOverview(this.kernelState, nodeId);
  }

  briefing(unitId: string): ChassisBriefing | null {
    const agent = this.kernelState.agents[unitId];
    if (!agent) return null;
    return { ...summarizeChassis(agent), ordersText: buildUnitOrdersText(agent), telemetry: this.readTelemetry(unitId, false).telemetry };
  }

  /** Localhost world controls (weather, quota reset). Returns null for an unknown kind. */
  triggerWorldEvent(event: JsonRecord, nowMs: number): SectorEffects | null {
    if (readString(event, "kind") === "reset_quota") return this.apply({ type: "UTC_ROLLOVER", nowMs });
    const worldEvent = buildWorldEvent(this.kernelState.clock.epochMin, event, nowMs);
    if (!worldEvent) return null;
    this.kernelState.activeEvents.push(worldEvent);
    return this.stepSubtick(nowMs);
  }

  observerSnapshot(): JsonRecord { return buildObserverSnapshot(this.kernelState, this.observerLog); }
  buildPlanetSnapshot(): JsonRecord { return buildPlanetOverview(this.kernelState, this.observerLog); }

  buildWebSnapshots(): { bootstrap: JsonRecord; highlights: JsonRecord; chronicle: JsonRecord } {
    const disc = this.discoveredUnion();
    return { bootstrap: buildWebBootstrap(this.kernelState, this.observerLog, disc), highlights: buildWebHighlights(this.kernelState, this.observerLog), chronicle: buildWebChronicle(this.kernelState, this.observerLog) };
  }

  private recordThought(agent: AgentUnit, tool: string, diagNote: string): void {
    const { subtickCount, epochMin } = this.kernelState.clock;
    this.observerLog.thoughts.push({ subtick: subtickCount, epochMin, unitId: agent.agentId, callsign: agent.callsign, tool, diagNote });
    this.observerLog.thoughts.splice(0, this.observerLog.thoughts.length - MAX_OBSERVER_THOUGHTS);
  }

  private updateBeliefAndShadowMute(unitId: string, toolName: string, args: JsonRecord, diagNote: string | undefined, res: StepResult): void {
    const text = [diagNote ?? "", readString(args, "message") ?? "", readString(args, "content") ?? "", readString(args, "reason") ?? ""].filter((s) => s.length > 0).join(" | ");
    applyBeliefSignalAndShadowMute(this.observerLog, res.state.agents, unitId, { tool: toolName, text, ok: res.commandResults[0]?.ok !== false, subtick: res.state.clock.subtickCount });
  }

  private recordCommandSideEffects(unitId: string, res: StepResult): void {
    for (const outcome of res.commandResults) {
      const summary = outcome.ok ? (outcome.summary ?? "ok") : `${outcome.fault?.code ?? "REJECTED"}: ${outcome.fault?.message ?? ""}`;
      this.observerLog.commandOutcomes.push({ subtick: res.state.clock.subtickCount, unitId, tool: outcome.tool, ok: outcome.ok, summary });
      if (outcome.tool === "survey" && outcome.ok && Array.isArray(outcome.data?.["scannedH3"])) {
        this.recordDiscovered(unitId, outcome.data["scannedH3"].filter((x): x is string => typeof x === "string"));
      }
    }
    this.observerLog.commandOutcomes.splice(0, this.observerLog.commandOutcomes.length - MAX_OBSERVER_OUTCOMES);
    this.recordTransmissions(unitId, res);
    this.observerLog.transmissions.splice(0, this.observerLog.transmissions.length - MAX_OBSERVER_TX);
  }

  private recordTransmissions(unitId: string, res: StepResult): void {
    const agent = res.state.agents[unitId];
    if (!agent) return;
    for (const ev of res.events) {
      if (ev.type !== "RF_TRANSMITTED") continue;
      const shared = Array.isArray(ev.data?.["sharedH3"]) ? ev.data["sharedH3"].filter((x): x is string => typeof x === "string") : [];
      const recipients = Array.isArray(ev.data?.["recipientIds"]) ? ev.data["recipientIds"].filter((x): x is string => typeof x === "string") : [];
      if (shared.length > 0) for (const rid of recipients) this.recordDiscovered(rid, shared);
      this.observerLog.transmissions.push({
        subtick: res.state.clock.subtickCount, epochMin: res.state.clock.epochMin,
        fromUnitId: agent.agentId, fromCallsign: agent.callsign,
        scope: typeof ev.data?.["scope"] === "string" ? ev.data["scope"] : "local",
        channel: typeof ev.data?.["channel"] === "string" ? ev.data["channel"] : "local",
        message: typeof ev.data?.["message"] === "string" ? ev.data["message"] : "",
        recipients: typeof ev.data?.["recipients"] === "number" ? ev.data["recipients"] : 0,
      });
    }
  }
}
