/**
 * Stateful wrapper around the pure `@revirra/kernel`: charted ground per node, hardware tool
 * dispatch, sponsor signals and observer logs. Loading ground and saving are up to `WorldDO`.
 */

import { CATALOGUE } from "@revirra/catalogue";
import type { DeployRequest, DevEvent, NodeOverview } from "@revirra/contract";
import {
  createInitialWorld,
  stepKernel,
  type AgentUnit,
  type CatalogueData,
  type HexCell,
  type KernelEnvelope,
  type StepResult,
  type WorldState,
} from "@revirra/kernel";
import type { McpTelemetryDelta } from "../mcp/types.ts";
import type { JsonRecord } from "../util.ts";
import { SUBTICK_INTERVAL_MS } from "./alarm-mux.ts";
import { buildNodeOverview, prepareChassis, summarizeChassis, type DeployError } from "./chassis.ts";
import { parseDealings, recordDealings, recordTalk, type DealingsLog } from "./dealings.ts";
import { getDevPacingProfile, parseDevPacingMode, stepRealtimeMcpTask, type DevPacingMode } from "./dev-pacing.ts";
import { translateMcpToolCall } from "./mcp-tool-bridge.ts";
import { NodeHomes, type HomeLog, type Words } from "./home-log.ts";
import { recordAfterthought, recordHomes, recordSpoken, recordTrips, type HomeWitness } from "./home-moments.ts";
import { StoryBook } from "./story-log.ts";
import { tellNext } from "./story-moments.ts";
import { NodeCharts, type ChartEntry } from "./node-charts.ts";
import { parseObserverLog, recordOutcomes, recordThought, recordTransmissions, stringsOf, type ObserverLog } from "./observer-log.ts";
import { buildObserverSnapshot } from "./observer-snapshot.ts";
import type { ChassisBriefing } from "./world-types.ts";
import { buildSponsorEnvelope, resolveOwnedUnit, type OwnedUnitResult, type SignalPayload } from "./sponsor-actions.ts";
import { DeliveryMemo, buildRosterStatus, buildUnitOrdersText, deliverTelemetry, epochMinToIso, quietNote } from "./telemetry.ts";
import { formatScan } from "./telemetry-terrain.ts";
import type { ViewerContext } from "./viewer.ts";
import { describeAction } from "./viewer-text.ts";
import { buildWorldEvent } from "./world-events.ts";
import type { SavedWorld, WorldChanges } from "./world-store.ts";

const ENDED_EVENT_RETENTION_MIN = 1440;

/** Names a place for telemetry and for viewers: `38 km SE of Lisbon, Southern Europe`. */
export type PlaceDescriber = (h3Index: string) => string;

export interface WorldKernelConfig {
  seed: number;
  startRealTimeMs: number;
  describePlace: PlaceDescriber;
  cells?: readonly HexCell[];
}

export type DeployOutcome =
  | { ok: true; unitId: string; callsign: string }
  | { ok: false; error: DeployError; status: 400 | 409 };

export type SignalOutcome =
  | { ok: true; unitId: string }
  | Extract<OwnedUnitResult, { ok: false }>;

export interface ToolOutcome {
  result: string;
  delta: McpTelemetryDelta;
}

const NO_CARRIER: McpTelemetryDelta = { telemetry: "[CARRIER: UNKNOWN_UNIT]", rf_messages: [] };

/** Nothing left to simulate for this chassis until somebody makes contact again. */
function isDormant(unit: AgentUnit): boolean {
  if (unit.lifecycleState === "DESTROYED") return true;
  if (unit.transit) return false;
  return unit.uplinkLost && unit.taskQueue.length === 0 && unit.lifecycleState !== "ACTIVE";
}

function formatToolResult(toolName: string, res: StepResult): string {
  const outcome = res.commandResults[0];
  if (outcome?.ok) return outcome.summary ?? `[CMD_ACCEPTED] ${toolName}`;
  const message = outcome?.fault?.message ?? "rejected";
  return message.startsWith("[") ? message : `[${outcome?.fault?.code ?? "CMD_REJECTED"}] ${message}`;
}

/** The thought that came with the order of this very moment. */
function thoughtOf(log: ObserverLog, unitId: string, epochMin: number): Words | undefined {
  const last = log.thoughts.findLast((t) => t.unitId === unitId);
  return last && last.epochMin === epochMin ? { who: last.callsign, text: last.diagNote, how: "thought" } : undefined;
}

const OLD_FOG = { depthM: CATALOGUE.fog.depthM[1] };

export class WorldKernel {
  private readonly catalogue: CatalogueData = CATALOGUE;
  private readonly describePlace: PlaceDescriber;
  private readonly memo = new DeliveryMemo();
  private charts = new NodeCharts();
  private homes = new NodeHomes();
  private stories = new StoryBook();
  private readonly unsavedCells = new Set<string>();
  private readonly observerLog: ObserverLog = { thoughts: [], transmissions: [], commandOutcomes: [] };
  private readonly book: DealingsLog = { dealings: [], bonds: {} };
  private kernelState: WorldState;
  private devPacingMode: DevPacingMode | null = null;

  constructor(config: WorldKernelConfig) {
    this.describePlace = config.describePlace;
    this.kernelState = createInitialWorld({ seed: config.seed, startRealTimeMs: config.startRealTimeMs, cells: config.cells ?? [] });
  }

  static restore(saved: SavedWorld, charted: readonly ChartEntry[], describePlace: PlaceDescriber): WorldKernel {
    const kernel = new WorldKernel({ seed: saved.kernelState.seed, startRealTimeMs: 0, describePlace });
    // A world saved before a field existed starts it empty.
    kernel.kernelState = { ...kernel.kernelState, ...saved.kernelState };
    // Banks that rose before fog had a depth are as deep as banks get.
    kernel.kernelState.acidFogs = kernel.kernelState.acidFogs.map((fog) => ({ ...OLD_FOG, ...fog }));
    kernel.charts = NodeCharts.restore(charted);
    Object.assign(kernel.observerLog, parseObserverLog(saved.observerLog));
    Object.assign(kernel.book, parseDealings(saved.dealings));
    kernel.homes = NodeHomes.restore(saved.homes ?? new Map());
    kernel.stories = StoryBook.restore(saved.stories ?? new Map());
    kernel.setDevPacing(parseDevPacingMode(saved.devPacingMode));
    return kernel;
  }

  /** Every chassis is asleep and no timer is pending: time may stop until somebody comes back. */
  get isIdle(): boolean { return this.kernelState.timers.length === 0 && Object.values(this.kernelState.agents).every(isDormant); }
  get state(): WorldState { return this.kernelState; }
  get epochIso(): string { return epochMinToIso(this.kernelState.clock.epochMin); }
  setDevPacing(mode: DevPacingMode | null): void { this.devPacingMode = mode; }
  getDevPacing(): DevPacingMode | null { return this.devPacingMode; }
  getAlarmIntervalMs(): number { return getDevPacingProfile(this.devPacingMode)?.alarmMs ?? SUBTICK_INTERVAL_MS; }

  /** Everything to persist. Changed ground and new charts are handed over once. */
  takeChanges(): WorldChanges {
    const ground = [...this.unsavedCells].flatMap((h3) => this.kernelState.cells[h3] ?? []);
    this.unsavedCells.clear();
    return { kernelState: this.kernelState, observerLog: this.observerLog, dealings: this.book, devPacingMode: this.devPacingMode, ground, charted: this.charts.takeUnsaved(), homeLogs: this.homes.takeUnsaved(), tales: this.stories.takeUnsaved() };
  }

  /** What a node has charted: only that can be passed on. */
  hasCharted(nodeId: string, h3: string): boolean {
    return this.charts.knownTo(nodeId).has(h3);
  }

  viewer(): ViewerContext {
    return { state: this.kernelState, log: this.observerLog, book: this.book, homes: this.homes, tales: this.stories.tales, charted: this.charts.union(), placeOf: this.describePlace };
  }

  /** Charted ground of one region, for the public map. */
  chartedIn(region: string): ReadonlySet<string> {
    return this.charts.inRegion(region);
  }

  /** What a node's owner will want to know on coming back. */
  homeOf(nodeId: string): HomeLog {
    return this.homes.of(nodeId);
  }

  private get witness(): HomeWitness {
    return { homes: this.homes, stories: this.stories, log: this.observerLog, catalogue: this.catalogue };
  }

  private reveal(unitId: string, cells: readonly string[]): void {
    const nodeId = this.kernelState.agents[unitId]?.nodeId;
    if (nodeId) this.charts.reveal(nodeId, cells);
  }

  private apply(envelope: KernelEnvelope): void {
    this.absorb(stepKernel(this.kernelState, envelope, this.catalogue));
  }

  private absorb(res: StepResult): void {
    recordTrips(this.witness, this.kernelState, res.state);
    this.kernelState = res.state;
    recordDealings(this.book, res, this.observerLog);
    recordHomes(this.witness, res, this.book.dealings);
    for (const h3 of res.state.dirtyCells) this.unsavedCells.add(h3);
    const cutoff = res.state.clock.epochMin - ENDED_EVENT_RETENTION_MIN;
    res.state.activeEvents = res.state.activeEvents.filter((e) => !e.endedEmitted || e.endsAtEpochMin > cutoff);
    for (const agent of Object.values(res.state.agents)) this.charts.reveal(agent.nodeId, [agent.h3Index]);
  }

  stepSubtick(nowMs: number): void {
    const deltaRealSec = getDevPacingProfile(this.devPacingMode)?.deltaRealSec ?? 15;
    this.apply({ type: "SUBTICK", nowMs, deltaRealSec });
  }

  /** The owner's agent or console spoke: every chassis on the node stays linked. */
  heartbeat(nodeId: string, nowMs: number): void {
    this.apply({ type: "CLIENT_HEARTBEAT", nodeId, nowMs });
  }

  deploy(sponsorId: string, request: DeployRequest, landingH3: string, nowMs: number): DeployOutcome {
    const result = prepareChassis(this.kernelState, this.catalogue, sponsorId, request, landingH3);
    if (!result.ok) return result;
    const { agentId, callsign } = result.agent;
    this.apply({ type: "DEPLOY_UNIT", agent: result.agent, nowMs });
    // The pod drifts on the way down: chart the ground where it really came to rest.
    const touchdown = this.kernelState.cells[this.kernelState.agents[agentId]?.h3Index ?? ""];
    if (touchdown) this.reveal(agentId, [touchdown.h3Index, ...touchdown.neighbors]);
    return { ok: true, unitId: agentId, callsign };
  }

  ownedChassis(sponsorId: string, requested: string | undefined): OwnedUnitResult {
    return resolveOwnedUnit(this.kernelState, sponsorId, requested);
  }

  signal(kind: "directive" | "ping", sponsorId: string, payload: SignalPayload, nowMs: number): SignalOutcome {
    const owned = this.ownedChassis(sponsorId, payload.unit_id);
    if (!owned.ok) return owned;
    this.apply(buildSponsorEnvelope(this.kernelState, { kind, unitId: owned.unitId, sponsorId, payload, nowMs }));
    return { ok: true, unitId: owned.unitId };
  }

  executeTool(unitId: string, toolName: string, args: JsonRecord, diagNote: string | undefined, nowMs: number): ToolOutcome {
    const agent = this.kernelState.agents[unitId];
    if (!agent) return { result: "[CMD_REJECTED] unknown unit", delta: NO_CARRIER };
    if (diagNote) this.think(agent, toolName, diagNote);
    const mapped = translateMcpToolCall(toolName, args, this.kernelState, agent);
    if ("reply" in mapped) return { result: mapped.reply, delta: this.readTelemetry(unitId) };
    const res = stepKernel(this.kernelState, { type: "COMMAND_BATCH", agentId: unitId, nowMs, toolCalls: [mapped] }, this.catalogue);
    this.absorb(res);
    this.recordCommandSideEffects(unitId, res, describeAction(mapped, this.kernelState, this.charts.union()) ?? "");
    if (res.commandResults[0]?.ok) this.stepRealtime(unitId, nowMs);
    const scan = stringsOf(res.commandResults[0]?.data?.["scannedH3"]);
    const report = scan.length > 0 ? `:\n${formatScan(this.kernelState, agent, scan)}` : "";
    return { result: `${formatToolResult(toolName, res)}${report}`, delta: this.readTelemetry(unitId, scan.length > 0) };
  }

  private think(agent: AgentUnit, toolName: string, diagNote: string): void {
    const { clock } = this.kernelState;
    recordThought(this.observerLog, clock, agent, toolName, diagNote);
    recordAfterthought(this.witness, agent, toolName, diagNote, clock.epochMin);
  }

  /** Localhost `realtime` pacing only: finish queued work inside the same call. */
  private stepRealtime(unitId: string, nowMs: number): void {
    const profile = getDevPacingProfile(this.devPacingMode);
    const stepped = profile ? stepRealtimeMcpTask(this.kernelState, unitId, this.catalogue, nowMs, profile) : null;
    if (stepped) this.absorb(stepped);
  }

  /** Hands over everything the agent has not been shown yet. */
  readTelemetry(unitId: string, hasScanReport = false): McpTelemetryDelta {
    const agent = this.kernelState.agents[unitId];
    if (!agent) return NO_CARRIER;
    return deliverTelemetry(this.kernelState, agent, this.catalogue, { known: this.charts.knownTo(agent.nodeId), place: this.describePlace(agent.h3Index), hasScanReport }, this.memo);
  }

  hasUnread(unitId: string): boolean {
    const agent = this.kernelState.agents[unitId];
    return agent !== undefined && this.memo.hasUnread(agent);
  }

  /** What a wait without news comes back with. */
  quietNote(unitId: string): string {
    const agent = this.kernelState.agents[unitId];
    return agent ? quietNote(this.kernelState, agent, this.catalogue) : "";
  }

  nodeOverview(nodeId: string): NodeOverview {
    return buildNodeOverview(this.kernelState, nodeId, this.catalogue);
  }

  /** Roster entry. An agent that asks for it may have lost its context: its next reading is complete. */
  briefing(unitId: string): ChassisBriefing | null {
    const agent = this.kernelState.agents[unitId];
    if (!agent) return null;
    this.memo.forget(unitId);
    return { ...summarizeChassis(agent, this.catalogue), ordersText: buildUnitOrdersText(agent), statusText: buildRosterStatus(this.kernelState, agent, this.describePlace(agent.h3Index), this.catalogue) };
  }

  /** Localhost world controls. Returns false for an event it cannot place. */
  triggerWorldEvent(event: DevEvent, nowMs: number): boolean {
    const worldEvent = buildWorldEvent(this.kernelState, event, nowMs);
    if (!worldEvent) return false;
    this.kernelState.activeEvents.push(worldEvent);
    this.stepSubtick(nowMs);
    return true;
  }

  observerSnapshot(): ReturnType<typeof buildObserverSnapshot> { return buildObserverSnapshot(this.kernelState, this.observerLog); }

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
    if (!agent) return;
    if (res.commandResults.some((o) => o.ok)) tellNext(this.witness, res.state, agent, action, thoughtOf(this.observerLog, unitId, res.state.clock.epochMin));
    const spoken = recordTransmissions(this.observerLog, agent, res);
    const messages = this.observerLog.transmissions.slice(this.observerLog.transmissions.length - spoken.length);
    spoken.forEach((addressed, i) => {
      recordTalk(this.book, res.state, agent, addressed);
      recordSpoken(this.witness, res.state, agent, messages[i]?.message ?? "", addressed);
    });
  }
}
