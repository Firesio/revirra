/**
 * Production `SectorKernelPort` adapter backed by the real pure `@revirra/kernel`
 * (`stepKernel`, `createInitialWorld`, `createAgentUnit`, `DEFAULT_CATALOGUE`),
 * with strict per-unit Fog of War, full 19-tool MCP dispatch, and observer logs.
 */

import {
  DEFAULT_CATALOGUE,
  createInitialWorld,
  projectAgentTelemetry,
  stepKernel,
  type ActiveWorldEvent,
  type AgentUnit,
  type CatalogueData,
  type HexCell,
  type StepResult,
  type ToolCallInput,
  type WorldState,
} from "@revirra/kernel";
import type { ToolCall } from "@revirra/link/protocol";
import type { JsonRecord } from "../cf-types.ts";
import type { ColdBootContext, McpTelemetryDelta } from "../mcp/handler.ts";
import { readNumber, readString } from "../util.ts";
import type {
  SectorCellRecord,
  SectorKernelPort,
  SectorStepOutput,
  SectorUnitRecord,
  SectorWakeRequest,
  SectorWorldSnapshot,
} from "./kernel-port.ts";
import { translateMcpToolCall } from "./mcp-tool-bridge.ts";
import { createInitialAgent, toSectorCell, toSectorUnit, type RealKernelUnitConfig } from "./real-kernel-mappers.ts";
import {
  buildMcpTelemetryDelta,
  buildObserverSnapshot,
  buildUnitOrdersText,
  epochMinToIso,
  formatUnitRecentConsoleLog,
  type ObserverLog,
} from "./real-kernel-telemetry.ts";
import { applySetHostingMode, recordTurnThoughtsAndBelief, spawnSponsorUnit } from "./dev-actions.ts";
import { SUBTICK_INTERVAL_MS } from "./alarm-mux.ts";
import { applyPacingToWorldState, getDevPacingProfile, parseDevPacingMode, stepRealtimeMcpTask, type DevPacingMode } from "./dev-pacing.ts";
import { applyBeliefJudgeVerdict, applyBeliefSignalAndShadowMute, collectPendingBeliefJudge, type BeliefJudgeJob, type BeliefJudgeResult } from "./belief-monitor.ts";
import { hydrateLegacyV3State, parseDiscoveredMap, parseObserverLog, parseSnapshotEnvelope } from "./kernel-snapshot.ts";
import { getUnitDiscoveredSet, mergeNodeDiscovered, syncAllNodesFog } from "./node-fog.ts";
import { buildPlanetOverview } from "./web-planet-projector.ts";
import { buildWebBootstrap, buildWebChronicle, buildWebHighlights, buildWebSubtickDiff } from "./web-snapshot-projector.ts";

const MAX_OBSERVER_THOUGHTS = 120;
const MAX_OBSERVER_TX = 120;
const MAX_OBSERVER_OUTCOMES = 200;
const ENDED_EVENT_RETENTION_MIN = 1440;

export type { RealKernelUnitConfig };

export interface RealKernelAdapterConfig {
  sectorId: string;
  seed: number;
  cells: readonly HexCell[];
  landingCorridorH3: string;
  units: readonly RealKernelUnitConfig[];
  catalogue?: CatalogueData;
  startRealTimeMs?: number;
  windDirectionDeg?: number;
  windSpeedMs?: number;
  devPacingMode?: DevPacingMode | null;
}

export class RealSectorKernelAdapter implements SectorKernelPort {
  private readonly catalogue: CatalogueData;
  private readonly discoveredByUnit = new Map<string, Set<string>>();
  private readonly observerLog: ObserverLog = { thoughts: [], transmissions: [], commandOutcomes: [] };
  private kernelState: WorldState;
  private devPacingMode: DevPacingMode | null = null;

  constructor(config: RealKernelAdapterConfig) {
    this.catalogue = config.catalogue ?? DEFAULT_CATALOGUE;
    const agents = config.units.map((u, idx) => createInitialAgent(u, idx, this.catalogue));
    this.kernelState = createInitialWorld({
      sectorId: config.sectorId,
      seed: config.seed,
      startRealTimeMs: config.startRealTimeMs ?? 0,
      windDirectionDeg: config.windDirectionDeg,
      windSpeedMs: config.windSpeedMs,
      cells: config.cells,
      landingCorridorH3: config.landingCorridorH3,
      agents,
    });
    this.setDevPacing(config.devPacingMode ?? null);
    for (const agent of agents) this.seedUnitFog(agent);
  }

  get state(): WorldState { return this.kernelState; }
  setDevPacing(mode: DevPacingMode | null): void { this.devPacingMode = mode; applyPacingToWorldState(this.kernelState, mode); }
  getDevPacing(): DevPacingMode | null { return this.devPacingMode; }
  getAlarmIntervalMs(): number { return getDevPacingProfile(this.devPacingMode)?.alarmMs ?? SUBTICK_INTERVAL_MS; }

  exportSnapshot(): string {
    const discovered: Record<string, string[]> = {};
    for (const [unitId, set] of this.discoveredByUnit.entries()) discovered[unitId] = Array.from(set);
    return JSON.stringify({ kernelState: this.kernelState, discovered, observerLog: this.observerLog, devPacingMode: this.devPacingMode });
  }

  static fromSnapshot(rawJson: string, catalogue: CatalogueData = DEFAULT_CATALOGUE): RealSectorKernelAdapter | null {
    const env = parseSnapshotEnvelope(rawJson);
    const rawState = env?.["kernelState"];
    if (!env || !rawState || typeof rawState !== "object") {
      return null;
    }
    const stub = new RealSectorKernelAdapter({
      sectorId: "s01-sf-bay",
      seed: 1,
      cells: [],
      landingCorridorH3: "",
      units: [],
      catalogue,
    });
    const parsedState: WorldState = JSON.parse(JSON.stringify(rawState));
    hydrateLegacyV3State(parsedState);
    stub.kernelState = parsedState;
    const discovered = parseDiscoveredMap(env["discovered"]);
    stub.discoveredByUnit.clear();
    for (const [k, v] of discovered.entries()) {
      stub.discoveredByUnit.set(k, v);
    }
    syncAllNodesFog(stub.discoveredByUnit, stub.kernelState);
    const restoredLog = parseObserverLog(env["observerLog"]);
    stub.observerLog.thoughts = restoredLog.thoughts;
    stub.observerLog.transmissions = restoredLog.transmissions;
    stub.observerLog.commandOutcomes = restoredLog.commandOutcomes;
    stub.observerLog.beliefByUnit = restoredLog.beliefByUnit ?? {};
    stub.setDevPacing(parseDevPacingMode(env["devPacingMode"]));
    return stub;
  }

  initialSectorUnits(): SectorUnitRecord[] {
    return Object.values(this.kernelState.agents).map(toSectorUnit);
  }

  initialSectorCells(): SectorCellRecord[] {
    return Object.values(this.kernelState.cells).map(toSectorCell);
  }

  private seedUnitFog(agent: AgentUnit): void {
    const list = [agent.h3Index, ...(this.kernelState.cells[agent.h3Index]?.neighbors ?? [])];
    mergeNodeDiscovered(this.discoveredByUnit, this.kernelState, agent.agentId, list);
  }

  private recordDiscovered(unitId: string, h3List: readonly string[]): void {
    mergeNodeDiscovered(this.discoveredByUnit, this.kernelState, unitId, h3List);
  }

  stepSubtick(world: SectorWorldSnapshot, nowMs: number): SectorStepOutput {
    const deltaRealSec = getDevPacingProfile(this.devPacingMode)?.deltaRealSec ?? 15;
    const res = stepKernel(this.kernelState, { type: "SUBTICK", nowMs, deltaRealSec }, this.catalogue);
    for (const agent of Object.values(res.state.agents)) this.recordDiscovered(agent.agentId, [agent.h3Index]);
    return this.syncAndProject(world, res);
  }

  advanceSubticks(world: SectorWorldSnapshot, count: number, nowMs: number): SectorStepOutput {
    const steps = Math.max(1, Math.min(200, Math.floor(count)));
    let currentMs = nowMs;
    let last = this.stepSubtick(world, currentMs);
    for (let i = 1; i < steps; i += 1) {
      currentMs += 15_000;
      last = this.stepSubtick(world, currentMs);
    }
    return last;
  }

  applyTurnSubmit(
    world: SectorWorldSnapshot,
    input: { unit_id: string; wake_nonce: string; thought: string; tool_calls: ToolCall[]; now_ms: number; actual_tokens?: number },
  ): SectorStepOutput {
    const agent = this.kernelState.agents[input.unit_id];
    const mapped = agent
      ? input.tool_calls
          .map((c) => translateMcpToolCall(c.name, c.arguments, this.kernelState, agent))
          .filter((c): c is ToolCallInput => c !== null)
      : [];
    const hasMatchingLock = agent && agent.wakeLock.nonce === input.wake_nonce;
    const tokensUsed = input.actual_tokens ?? 120;
    const envelope = hasMatchingLock
      ? ({ type: "SUBMIT_TURN_RESULT", agentId: input.unit_id, wakeNonce: input.wake_nonce, nowMs: input.now_ms, thought: input.thought, toolCalls: mapped, tokensUsed } as const)
      : ({ type: "COMMAND_BATCH", agentId: input.unit_id, nowMs: input.now_ms, toolCalls: mapped } as const);
    const res = stepKernel(this.kernelState, envelope, this.catalogue);
    recordTurnThoughtsAndBelief(res.state, this.observerLog, input.unit_id, input.thought, input.tool_calls, res.commandResults.every((c) => c.ok), MAX_OBSERVER_THOUGHTS);
    this.recordCommandSideEffects(input.unit_id, res);
    return this.syncAndProject(world, res);
  }

  executeMcpTool(
    world: SectorWorldSnapshot,
    unitId: string,
    toolName: string,
    args: JsonRecord,
    diagNote: string | undefined,
    nowMs: number,
  ): { result: string; delta: McpTelemetryDelta; step: SectorStepOutput } {
    const agent = this.kernelState.agents[unitId];
    if (!agent) {
      const emptyDelta: McpTelemetryDelta = { telemetry: "[CARRIER: UNKNOWN_UNIT]", rf_messages: [], pending_count: 0 };
      return { result: "[CMD_REJECTED] unknown unit", delta: emptyDelta, step: this.emptyOutput() };
    }
    if (diagNote) {
      this.observerLog.thoughts.push({ subtick: this.kernelState.clock.subtickCount, epochMin: this.kernelState.clock.epochMin, unitId, callsign: agent.callsign, tool: toolName, diagNote });
      if (this.observerLog.thoughts.length > MAX_OBSERVER_THOUGHTS) this.observerLog.thoughts.splice(0, this.observerLog.thoughts.length - MAX_OBSERVER_THOUGHTS);
    }
    const mapped = translateMcpToolCall(toolName, args, this.kernelState, agent);
    if (!mapped) {
      const delta = this.readMcpTelemetry(unitId, false);
      return { result: toolName === "standing_order" ? `[CMD_DONE] standing_orders=${String(agent.standingOrders.length)}` : `[CMD_REJECTED] invalid arguments for ${toolName}`, delta, step: this.emptyOutput() };
    }
    const res = stepKernel(this.kernelState, { type: "COMMAND_BATCH", agentId: unitId, nowMs, toolCalls: [mapped] }, this.catalogue);
    this.updateBeliefAndShadowMute(unitId, toolName, args, diagNote, res);
    let step = this.syncAndProject(world, res);
    this.recordCommandSideEffects(unitId, res);
    const outcome = res.commandResults[0];
    const profile = outcome?.ok ? getDevPacingProfile(this.devPacingMode) : null;
    const stepped = profile?.autoStepOnMcp ? stepRealtimeMcpTask(this.kernelState, unitId, this.catalogue, nowMs, profile) : null;
    if (stepped) {
      for (const a of Object.values(stepped.state.agents)) this.recordDiscovered(a.agentId, [a.h3Index]);
      this.recordCommandSideEffects(unitId, stepped);
      step = this.syncAndProject(world, stepped);
    }
    const faultMsg = outcome?.fault?.message ?? "rejected";
    const resultText = outcome?.ok ? (outcome.summary ?? `[CMD_ACCEPTED] ${toolName}`) : faultMsg.startsWith("[") ? faultMsg : `[${outcome?.fault?.code ?? "CMD_REJECTED"}] ${faultMsg}`;
    return { result: resultText, delta: this.readMcpTelemetry(unitId, true), step };
  }

  readMcpTelemetry(unitId: string, drain = true): McpTelemetryDelta {
    const agent = this.kernelState.agents[unitId];
    if (!agent) return { telemetry: "[CARRIER: UNKNOWN_UNIT]", rf_messages: [], pending_count: 0 };
    return buildMcpTelemetryDelta(this.kernelState, agent, this.catalogue, getUnitDiscoveredSet(this.discoveredByUnit, this.kernelState, unitId), drain);
  }

  getColdBootContext(unitId: string): ColdBootContext | null {
    const agent = this.kernelState.agents[unitId];
    if (!agent) return null;
    const delta = buildMcpTelemetryDelta(this.kernelState, agent, this.catalogue, getUnitDiscoveredSet(this.discoveredByUnit, this.kernelState, unitId), false);
    return { callsign: agent.callsign, loadout: agent.loadout, ordersText: buildUnitOrdersText(agent), telemetry: delta.telemetry };
  }

  getNodeUnits(nodeId: string) {
    return Object.values(this.kernelState.agents)
      .filter((a) => a.nodeId === nodeId && a.lifecycleState !== "DESTROYED")
      .map((a) => ({ unit_id: a.agentId, callsign: a.callsign, loadout: a.loadout, h3_index: a.h3Index, lifecycle: a.lifecycleState, node_id: a.nodeId }));
  }

  applySponsorAction(
    world: SectorWorldSnapshot,
    input: { kind: "deploy" | "directive" | "ping"; sponsor_id: string; payload: JsonRecord; now_ms: number },
  ): SectorStepOutput {
    if (input.kind === "deploy") {
      const result = spawnSponsorUnit(this.kernelState, this.catalogue, input.sponsor_id, input.payload);
      if (!result.ok) return { ...this.emptyOutput(), error: result.error, status: 409 };
      this.seedUnitFog(result.agent);
      world.units.set(result.agent.agentId, toSectorUnit(result.agent));
      return { ...this.emptyOutput(), dirty_units: [result.agent.agentId], spectator_diff: buildWebSubtickDiff(this.kernelState, this.observerLog, this.discoveredUnion()) };
    }
    const unitId = readString(input.payload, "unit_id") ?? Object.keys(this.kernelState.agents)[0] ?? "";
    if (input.kind === "ping") {
      const targetH3 = readString(input.payload, "target_h3") ?? this.kernelState.landingCorridorH3;
      const note = readString(input.payload, "note") ?? "Orbital survey ping";
      return this.syncAndProject(world, stepKernel(this.kernelState, { type: "ORBITAL_PING", agentId: unitId, targetH3, note, nowMs: input.now_ms }, this.catalogue));
    }
    const text = readString(input.payload, "text") ?? "Review local survey data.";
    const delayMin = readNumber(input.payload, "light_delay_min") ?? 20;
    const directiveId = readString(input.payload, "directive_id") ?? `dir_${String(input.now_ms)}`;
    return this.syncAndProject(world, stepKernel(this.kernelState, { type: "SPONSOR_DIRECTIVE", agentId: unitId, directiveId, sponsorOperatorTag: input.sponsor_id, text, lightDelayMin: delayMin, nowMs: input.now_ms }, this.catalogue));
  }

  triggerDevEvent(world: SectorWorldSnapshot, event: JsonRecord, nowMs: number): SectorStepOutput {
    const kind = readString(event, "kind");
    if (kind === "reset_quota") return this.syncAndProject(world, stepKernel(this.kernelState, { type: "UTC_ROLLOVER", nowMs }, this.catalogue));
    if (kind === "set_pacing") {
      const mode = parseDevPacingMode(readString(event, "mode"));
      if (!mode) return { ...this.emptyOutput(), error: "invalid_pacing_mode", status: 400 };
      this.setDevPacing(mode);
      return { ...this.emptyOutput(), spectator_diff: buildWebSubtickDiff(this.kernelState, this.observerLog, this.discoveredUnion()) };
    }
    if (kind === "set_hosting_mode") {
      const dirty_units = applySetHostingMode(this.kernelState, world, event);
      return { ...this.emptyOutput(), dirty_units, spectator_diff: buildWebSubtickDiff(this.kernelState, this.observerLog, this.discoveredUnion()) };
    }
    if (kind === "directive" || kind === "ping" || kind === "deploy") return this.applySponsorAction(world, { kind, sponsor_id: readString(event, "sponsor_id") ?? "operator-dev", payload: event, now_ms: nowMs });
    if (kind === "acid_dust_front" || kind === "acid_monsoon" || kind === "orbital_debris_reentry") {
      const nowEpoch = this.kernelState.clock.epochMin;
      const dur = readNumber(event, "duration_min") ?? (kind === "acid_monsoon" ? 360 : kind === "orbital_debris_reentry" ? 60 : 720);
      const ev: ActiveWorldEvent = { eventId: `dev_${kind}_${String(nowMs)}`, kind, precursorAtEpochMin: nowEpoch - 1, startedAtEpochMin: readString(event, "phase") === "precursor" ? nowEpoch + 120 : nowEpoch - 1, endsAtEpochMin: nowEpoch + dur, precursorEmitted: false, activeEmitted: false, endedEmitted: false, severity: readNumber(event, "severity") ?? 0.85 };
      this.kernelState.activeEvents.push(ev);
      return this.stepSubtick(world, nowMs);
    }
    return this.emptyOutput();
  }
  getObserverSnapshot(): JsonRecord { return buildObserverSnapshot(this.kernelState, this.observerLog); }

  private discoveredUnion(): Set<string> {
    const out = new Set<string>();
    for (const set of this.discoveredByUnit.values()) for (const h3 of set) out.add(h3);
    return out;
  }
  buildWebSnapshots(): { bootstrap: JsonRecord; highlights: JsonRecord; chronicle: JsonRecord } {
    const disc = this.discoveredUnion();
    return { bootstrap: buildWebBootstrap(this.kernelState, this.observerLog, disc), highlights: buildWebHighlights(this.kernelState, this.observerLog), chronicle: buildWebChronicle(this.kernelState, this.observerLog) };
  }
  buildPlanetSnapshot(): JsonRecord { return buildPlanetOverview(this.kernelState, this.observerLog); }

  consumePendingBeliefJudge(unitId: string): BeliefJudgeJob | null {
    const agent = this.kernelState.agents[unitId];
    return agent ? collectPendingBeliefJudge(this.observerLog, unitId, agent.callsign) : null;
  }

  applyBeliefJudgeResult(unitId: string, verdict: BeliefJudgeResult): void {
    applyBeliefJudgeVerdict(this.observerLog, unitId, this.kernelState.clock.subtickCount, verdict);
  }

  private updateBeliefAndShadowMute(unitId: string, toolName: string, args: JsonRecord, diagNote: string | undefined, res: StepResult): void {
    const text = [diagNote ?? "", readString(args, "message") ?? "", readString(args, "content") ?? "", readString(args, "reason") ?? ""].filter((s) => s.length > 0).join(" | ");
    applyBeliefSignalAndShadowMute(this.observerLog, res.state.agents, unitId, { tool: toolName, text, ok: res.commandResults[0]?.ok !== false, subtick: res.state.clock.subtickCount });
  }

  private recordCommandSideEffects(unitId: string, res: StepResult): void {
    const agent = res.state.agents[unitId];
    for (const outcome of res.commandResults) {
      const summary = outcome.ok ? (outcome.summary ?? "ok") : `${outcome.fault?.code ?? "REJECTED"}: ${outcome.fault?.message ?? ""}`;
      this.observerLog.commandOutcomes.push({ subtick: res.state.clock.subtickCount, unitId, tool: outcome.tool, ok: outcome.ok, summary });
      if (outcome.tool === "survey" && outcome.ok && Array.isArray(outcome.data?.["scannedH3"])) {
        this.recordDiscovered(unitId, outcome.data["scannedH3"].filter((x): x is string => typeof x === "string"));
      }
    }
    if (this.observerLog.commandOutcomes.length > MAX_OBSERVER_OUTCOMES) this.observerLog.commandOutcomes.splice(0, this.observerLog.commandOutcomes.length - MAX_OBSERVER_OUTCOMES);
    for (const ev of res.events) {
      if (ev.type === "RF_TRANSMITTED" && agent) {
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
    if (this.observerLog.transmissions.length > MAX_OBSERVER_TX) this.observerLog.transmissions.splice(0, this.observerLog.transmissions.length - MAX_OBSERVER_TX);
  }

  private syncAndProject(world: SectorWorldSnapshot, res: StepResult): SectorStepOutput {
    this.kernelState = res.state;
    const cutoff = res.state.clock.epochMin - ENDED_EVENT_RETENTION_MIN;
    res.state.activeEvents = res.state.activeEvents.filter((e) => !e.endedEmitted || e.endsAtEpochMin > cutoff);
    world.subtick = res.state.clock.subtickCount;
    world.epoch_iso = epochMinToIso(res.state.clock.epochMin);
    for (const h3 of res.state.dirtyCells) { const cell = res.state.cells[h3]; if (cell) world.cells.set(h3, toSectorCell(cell)); }
    for (const agentId of res.state.dirtyAgents) { const agent = res.state.agents[agentId]; if (agent) world.units.set(agentId, toSectorUnit(agent)); }
    const recent = res.state.recentHighlights.slice(-5);
    const highlights = recent.map((h) => ({ highlight_id: h.eventId, score: h.score, category: h.category, unit_id: h.agentIds[0] ?? null, summary: h.summary }));
    const allAsleep = Object.values(res.state.agents).every((a) => (a.lifecycleState === "BLACKOUT" || a.lifecycleState === "SEALED_STANDBY") && a.taskQueue.length === 0);
    return {
      dirty_cells: [...res.state.dirtyCells],
      dirty_units: [...res.state.dirtyAgents],
      dirty_structures: [...res.state.dirtyStructures],
      deleted_timers: [],
      upserted_timers: [],
      spectator_diff: buildWebSubtickDiff(res.state, this.observerLog, this.discoveredUnion()),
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
      if (!agent || !view) continue;
      const delta = buildMcpTelemetryDelta(res.state, agent, this.catalogue, getUnitDiscoveredSet(this.discoveredByUnit, res.state, agent.agentId), false);
      const recentLog = formatUnitRecentConsoleLog(this.observerLog, agent.agentId);
      const telemetry = [`ASSET: Autonomous Chassis MK-I | CALLSIGN ${agent.callsign} | PAYLOAD ${agent.loadout}`, buildUnitOrdersText(agent), delta.telemetry, recentLog].filter((s) => s.length > 0).join("\n\n");
      out.push({ unit_id: agent.agentId, wake_nonce: decision.wakeNonce, hosting_mode: agent.controlMode === "link_cli" ? "link" : agent.controlMode, telemetry, rf_inbox: [...view.untrustedRfBlocks, ...view.untrustedDirectiveBlocks], estimated_tokens: decision.reservedTokens });
    }
    return out;
  }

  private emptyOutput(): SectorStepOutput {
    return { dirty_cells: [], dirty_units: [], dirty_structures: [], deleted_timers: [], upserted_timers: [], spectator_diff: null, wakes: [], highlights: [], should_idle_sleep: false };
  }
}
