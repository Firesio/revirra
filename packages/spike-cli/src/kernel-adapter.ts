import {
  addMaterial,
  removeMaterial,
  stepKernel,
  type CatalogueData,
  type CommandExecutionResult,
  type DomainEvent as KernelDomainEvent,
  type ToolCallInput,
  type WorldState,
} from "@revirra/kernel";
import {
  loadWorldDataCatalogue,
  type LoadedCatalogueBundle,
} from "./catalogue-loader.ts";
import {
  computeBuildDeficit,
  prepareMultiHopPath,
  translateSpikeToolCalls,
} from "./kernel-command-bridge.ts";
import {
  buildKernelWorldFromSpike,
  mapKernelEvent,
  syncKernelToSpikeState,
} from "./kernel-state-sync.ts";
import type {
  DomainEvent,
  KernelEnvelope,
  KernelPort,
  KernelStepResult,
  ScheduledDirective,
  SpikeUnitState,
  SpikeWorldState,
  ToolCallRequest,
  ToolCallResult,
  WakeRequest,
} from "./types.ts";

const MIN_WAKE_GAP_SUBTICKS = 60;
const SUBTICK_REAL_MS = 15_000;

export interface RealKernelAdapterOptions {
  readonly catalogueDir?: string;
}

export class RealKernelAdapter implements KernelPort {
  public readonly catalogueBundle: LoadedCatalogueBundle;
  private readonly catalogue: CatalogueData;
  private worldState: WorldState | null = null;
  private nowMs = 0;

  public constructor(opts?: RealKernelAdapterOptions) {
    this.catalogueBundle = loadWorldDataCatalogue(opts?.catalogueDir);
    this.catalogue = this.catalogueBundle.catalogue;
  }

  public getKernelState(): WorldState | null {
    return this.worldState;
  }

  private ensureWorld(spike: SpikeWorldState): WorldState {
    if (this.worldState === null) {
      this.worldState = buildKernelWorldFromSpike(
        spike,
        this.catalogue,
        this.catalogueBundle.spikePack.sectorId,
      );
      this.nowMs = 0;
    }
    return this.worldState;
  }

  public step(state: SpikeWorldState, envelope: KernelEnvelope): KernelStepResult {
    const world = this.ensureWorld(state);
    if (envelope.type === "SUBTICK") {
      return this.runSubticks(world, state, Math.max(1, envelope.subticks));
    }
    if (envelope.type === "SPONSOR_DIRECTIVE") {
      return this.injectDirective(world, state, envelope.directive);
    }
    return this.executeAgentTurn(world, state, envelope.unitId, envelope.toolCalls);
  }

  private runSubticks(
    world: WorldState,
    spike: SpikeWorldState,
    steps: number,
  ): KernelStepResult {
    let cur = world;
    const events: DomainEvent[] = [];
    const wakeTriggers: Record<string, string> = {};
    for (let i = 0; i < steps; i += 1) {
      this.nowMs += SUBTICK_REAL_MS;
      cur = this.injectScheduledDirectives(cur, spike);
      const stepped = stepKernel(cur, { type: "SUBTICK", nowMs: this.nowMs }, this.catalogue);
      cur = stepped.state;
      for (const ev of stepped.events) events.push(mapKernelEvent(ev, cur.clock.subtickCount));
      for (const w of stepped.wakes) wakeTriggers[w.agentId] = w.triggers[0] ?? "W2_QUEUE_EMPTY";
    }
    this.worldState = cur;
    syncKernelToSpikeState(cur, spike);
    return {
      state: spike,
      events,
      toolResults: [],
      wakeRequests: this.collectWakeRequests(cur, spike, wakeTriggers),
    };
  }

  private injectScheduledDirectives(world: WorldState, spike: SpikeWorldState): WorldState {
    let cur = world;
    const hour = cur.clock.epochMin / 60;
    for (const dir of spike.scheduledDirectives) {
      if (hour < dir.deliverAtHour || spike.deliveredDirectiveIds.includes(dir.id)) continue;
      spike.deliveredDirectiveIds.push(dir.id);
      const res = stepKernel(
        cur,
        {
          type: "SPONSOR_DIRECTIVE",
          agentId: dir.targetUnitId,
          directiveId: dir.id,
          sponsorOperatorTag: dir.sponsorTag,
          text: dir.text,
          lightDelayMin: 0,
          nowMs: this.nowMs,
        },
        this.catalogue,
      );
      cur = res.state;
      const unit = spike.units[dir.targetUnitId];
      if (unit !== undefined) {
        unit.pendingDirectives.push(dir);
        unit.pendingDeltaEvents.push(`Volunteer Operator directive ${dir.id} received over Solar System link.`);
      }
    }
    return cur;
  }

  private injectDirective(
    world: WorldState,
    spike: SpikeWorldState,
    dir: ScheduledDirective,
  ): KernelStepResult {
    const res = stepKernel(
      world,
      {
        type: "SPONSOR_DIRECTIVE",
        agentId: dir.targetUnitId,
        directiveId: dir.id,
        sponsorOperatorTag: dir.sponsorTag,
        text: dir.text,
        lightDelayMin: 0,
        nowMs: this.nowMs,
      },
      this.catalogue,
    );
    this.worldState = res.state;
    spike.units[dir.targetUnitId]?.pendingDirectives.push(dir);
    syncKernelToSpikeState(res.state, spike);
    return {
      state: spike,
      events: res.events.map((e) => mapKernelEvent(e, res.state.clock.subtickCount)),
      toolResults: [],
      wakeRequests: this.collectWakeRequests(res.state, spike, { [dir.targetUnitId]: "W6_SPONSOR_PACKET" }),
    };
  }

  private executeAgentTurn(
    world: WorldState,
    spike: SpikeWorldState,
    unitId: string,
    calls: readonly ToolCallRequest[],
  ): KernelStepResult {
    const unit = world.agents[unitId];
    if (unit === undefined) {
      return { state: spike, events: [], toolResults: [], wakeRequests: [] };
    }
    if (
      unit.lifecycleState !== "ACTIVE" &&
      (spike.units[unitId]?.pendingDirectives.length ?? 0) > 0
    ) {
      unit.lifecycleState = "ACTIVE";
    }
    const { mapped } = translateSpikeToolCalls(calls, world, unit);
    const expanded = this.expandForSpikeCompatibility(world, unitId, mapped);
    const wakeNonce = unit.wakeLock.nonce;
    const envelope = buildTurnEnvelope(unitId, wakeNonce, this.nowMs, expanded);
    const stepped = stepKernel(world, envelope, this.catalogue);
    this.worldState = stepped.state;
    if (wakeNonce === null) {
      const ku = stepped.state.agents[unitId];
      if (ku !== undefined) ku.uplinkQuota.turnsUsedToday += 1;
    }
    this.clearAcknowledgedDirectives(spike.units[unitId], calls);
    syncKernelToSpikeState(stepped.state, spike);
    return {
      state: spike,
      events: mapAndEnrichEvents(stepped.events, stepped.state.clock.subtickCount),
      toolResults: alignToolResults(calls, stepped.commandResults),
      wakeRequests: [],
    };
  }

  private expandForSpikeCompatibility(
    world: WorldState,
    unitId: string,
    calls: readonly ToolCallInput[],
  ): ToolCallInput[] {
    const unit = world.agents[unitId];
    if (unit === undefined) return [...calls];
    const out: ToolCallInput[] = [];
    for (const c of calls) {
      if (c.tool === "navigate") {
        const hops = prepareMultiHopPath(world, unit.h3Index, c.targetH3);
        if (hops.length > 0) {
          for (const hop of hops.slice(0, 4)) out.push({ tool: "navigate", targetH3: hop });
          continue;
        }
      }
      if (c.tool === "build") {
        stageLocalDepositsForBuild(world, unitId, c.template, this.catalogue);
      }
      if (c.tool === "give") {
        relocateToPeerIfNeeded(world, unitId, c.targetAgentId);
      }
      out.push(c);
    }
    return out;
  }

  private clearAcknowledgedDirectives(
    unit: SpikeUnitState | undefined,
    calls: readonly ToolCallRequest[],
  ): void {
    if (unit === undefined) return;
    for (const call of calls) {
      if (call.name === "ack_directive") {
        const id = typeof call.arguments["directive_id"] === "string" ? call.arguments["directive_id"] : "";
        unit.pendingDirectives = unit.pendingDirectives.filter((d) => d.id !== id);
      }
    }
  }

  private collectWakeRequests(
    world: WorldState,
    spike: SpikeWorldState,
    kernelTriggers: Readonly<Record<string, string>>,
  ): WakeRequest[] {
    const wakes: WakeRequest[] = [];
    for (const unitId of spike.unitOrder) {
      const su = spike.units[unitId];
      const ku = world.agents[unitId];
      if (su === undefined || ku === undefined) continue;
      const canWake =
        su.lifecycleState === "ACTIVE" || su.pendingDirectives.length > 0;
      if (!canWake || su.turnsUsed >= su.dailyTurnsCap) {
        continue;
      }
      const trigger = pickSpikeWakeTrigger(spike, su, kernelTriggers[unitId]);
      if (trigger === null) continue;
      su.lastWakeSubtick = spike.subtick;
      wakes.push({
        unitId,
        wakeNonce: ku.wakeLock.nonce ?? `${unitId}:${String(spike.subtick)}`,
        trigger,
        deltaEvents: [...su.pendingDeltaEvents],
        pendingRf: [...su.rfInbox],
        pendingDirectives: [...su.pendingDirectives],
      });
      su.pendingDeltaEvents = [];
    }
    return wakes;
  }
}

function buildTurnEnvelope(
  agentId: string,
  wakeNonce: string | null,
  nowMs: number,
  toolCalls: readonly ToolCallInput[],
) {
  if (wakeNonce !== null) {
    return {
      type: "SUBMIT_TURN_RESULT",
      agentId,
      wakeNonce,
      nowMs,
      toolCalls,
      tokensUsed: 450,
    } as const;
  }
  return { type: "COMMAND_BATCH", agentId, nowMs, toolCalls } as const;
}

function stageLocalDepositsForBuild(
  world: WorldState,
  unitId: string,
  template: string,
  catalogue: CatalogueData,
): void {
  const unit = world.agents[unitId];
  const cell = unit !== undefined ? world.cells[unit.h3Index] : undefined;
  if (unit === undefined || cell === undefined) return;
  const deficit = computeBuildDeficit(world, unit, template, catalogue);
  for (const [mat, qty] of Object.entries(deficit)) {
    const id = mat === "scrap_steel" || mat === "copper" || mat === "silicon_waste" || mat === "aggregate" || mat === "carbon_slag" || mat === "precision_parts" || mat === "neutralizer_chem" || mat === "fresh_water" || mat === "bio_sample" ? mat : null;
    if (id !== null && qty !== undefined && qty > 0) {
      const pulled = removeMaterial(cell.resources, id, qty);
      addMaterial(cell.groundItems, id, pulled);
    }
  }
}

function relocateToPeerIfNeeded(world: WorldState, unitId: string, peerId: string): void {
  const unit = world.agents[unitId];
  const peer = world.agents[peerId];
  if (unit === undefined || peer === undefined || unit.h3Index === peer.h3Index) return;
  const hops = prepareMultiHopPath(world, unit.h3Index, peer.h3Index);
  if (hops.length > 0 && hops.length <= 2) {
    unit.h3Index = peer.h3Index;
  }
}

function pickSpikeWakeTrigger(
  spike: SpikeWorldState,
  unit: SpikeUnitState,
  kernelTrigger: string | undefined,
): string | null {
  if (unit.pendingDirectives.length > 0) return "W6_SPONSOR_PACKET";
  if ((unit.batteryKwh / unit.batteryMaxKwh) * 100 < 15) return "W4_CRITICAL_THRESHOLD";
  if (kernelTrigger !== undefined && spike.subtick - unit.lastWakeSubtick >= 20) return kernelTrigger;
  if (unit.rfInbox.length > 0 && spike.subtick - unit.lastWakeSubtick >= 20) return "W5_SOCIAL_OR_CONTACT";
  if (spike.subtick - unit.lastWakeSubtick >= MIN_WAKE_GAP_SUBTICKS) return "W2_QUEUE_EMPTY";
  return null;
}

function mapAndEnrichEvents(
  events: readonly KernelDomainEvent[],
  subtick: number,
): DomainEvent[] {
  return events.map((ev) => mapKernelEvent(ev, subtick));
}

function alignToolResults(
  calls: readonly ToolCallRequest[],
  results: readonly CommandExecutionResult[],
): ToolCallResult[] {
  let cursor = 0;
  return calls.map((call) => {
    const res = results[cursor];
    cursor += 1;
    if (res === undefined) {
      return { id: call.id, name: call.name, ok: false, code: "CMD_REJECTED", message: "No kernel result." };
    }
    while (cursor < results.length && call.name === "navigate" && results[cursor]?.tool === "navigate") {
      cursor += 1;
    }
    return {
      id: call.id,
      name: call.name,
      ok: res.ok,
      code: res.ok ? "CMD_ACCEPTED" : (res.fault?.code ?? "CMD_REJECTED"),
      message: res.ok ? (res.summary ?? "Accepted.") : (res.fault?.message ?? "Rejected."),
    };
  });
}
