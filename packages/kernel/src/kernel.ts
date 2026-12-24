import { createDefaultChannelRegistry } from "./channels/index";
import { executeCommandBatch } from "./commands/index";
import { touchDown } from "./commands/lift";
import { leavePodShell } from "./helpers/pod-shell";
import { replayKeptCalls } from "./helpers/relay-memory";
import {
  cloneWorldState,
  emitEvent,
  markDirtyAgent,
  maskSponsorOperatorTag,
  sanitizeUntrustedText,
} from "./helpers/state-utils";
import {
  relinkNode,
  runAcidFogSystem,
  runAirFilterSystem,
  runChassisTaskAndFirmwareSystem,
  runClockAndEventSystem,
  runPlateSystem,
  runPowerAndStructureSystem,
  runProjectionAndFlushSystem,
  runSpilloverAndBiosphereSystem,
  runSupplyDropSystem,
  runTerritoryAndCharterSystem,
  runTimerSystem,
  runWearSystem,
  runWeatherScheduler,
  startUplinkGrace,
} from "./systems/index";
import { chargeParkedChassis } from "./systems/plug-in";
import type {
  AgentUnit,
  CatalogueData,
  CommandExecutionResult,
  DomainEvent,
  KernelEnvelope,
  StepResult,
  WorldState,
} from "./types/index";

const MAX_DIRECTIVES = 12;
const DEFAULT_CHANNEL_REGISTRY = createDefaultChannelRegistry();

export function stepKernel(
  prevState: WorldState,
  envelope: KernelEnvelope,
  catalogue: CatalogueData,
): StepResult {
  const state = cloneWorldState(prevState);
  state.dirtyCells = [];
  state.dirtyAgents = [];
  state.dirtyStructures = [];
  const events: DomainEvent[] = [];
  if (envelope.type === "SUBTICK") {
    advanceSubtick(state, envelope.nowMs, envelope.deltaRealSec ?? 15, catalogue, events);
    return { state, events, commandResults: [] };
  }
  const commandResults = handleExternalEnvelope(state, envelope, catalogue, events);
  runProjectionAndFlushSystem(state, events);
  return { state, events, commandResults };
}

function advanceSubtick(
  state: WorldState,
  nowMs: number,
  deltaRealSec: number,
  catalogue: CatalogueData,
  events: DomainEvent[],
): void {
  const stepMin = Math.max(1, Math.round((deltaRealSec / 15) * 3));
  const dtHours = stepMin / 60;
  runWeatherScheduler(state);
  runSupplyDropSystem(state, events);
  runClockAndEventSystem(state, nowMs, stepMin, catalogue, events);
  runAcidFogSystem(state, stepMin, catalogue);
  runTimerSystem(state, nowMs, events);
  const powerOut = runPowerAndStructureSystem(state, dtHours, catalogue, DEFAULT_CHANNEL_REGISTRY, events);
  runAirFilterSystem(state, stepMin, catalogue, events);
  runSpilloverAndBiosphereSystem(state, stepMin, powerOut.emissions, catalogue, events);
  chargeParkedChassis(state, dtHours, catalogue);
  replayKeptCalls(state, nowMs, catalogue);
  runChassisTaskAndFirmwareSystem(state, stepMin, nowMs, powerOut.hexPools, catalogue, events);
  runPlateSystem(state, stepMin, events);
  runWearSystem(state, stepMin, catalogue, events);
  runTerritoryAndCharterSystem(state, events);
  runProjectionAndFlushSystem(state, events);
}

function handleExternalEnvelope(
  state: WorldState,
  env: Exclude<KernelEnvelope, { type: "SUBTICK" }>,
  catalogue: CatalogueData,
  events: DomainEvent[],
): CommandExecutionResult[] {
  switch (env.type) {
    case "COMMAND_BATCH": {
      const agent = state.agents[env.agentId];
      return agent
        ? executeCommandBatch(state, agent, env.toolCalls, { catalogue, nowMs: env.nowMs, events })
        : [];
    }
    case "SPONSOR_DIRECTIVE":
      handleSponsorDirective(state, env, events);
      return [];
    case "ORBITAL_PING":
      handleOrbitalPing(state, env, events);
      return [];
    case "CLIENT_HEARTBEAT":
      relinkNode(state, env.nodeId, env.nowMs, events);
      return [];
    case "DEPLOY_UNIT":
      handleDeployUnit(state, env.agent, env.nowMs, catalogue, events);
      return [];
  }
}

function handleSponsorDirective(
  state: WorldState,
  env: Extract<KernelEnvelope, { type: "SPONSOR_DIRECTIVE" }>,
  events: DomainEvent[],
): void {
  const agent = state.agents[env.agentId];
  if (!agent) {
    return;
  }
  const arrivesAt = state.clock.epochMin + Math.max(0, env.lightDelayMin);
  agent.directives.push({
    directiveId: env.directiveId,
    sponsorOperatorTag: maskSponsorOperatorTag(env.sponsorOperatorTag),
    text: sanitizeUntrustedText(env.text, 200),
    sentAtEpochMin: state.clock.epochMin,
    arrivesAtEpochMin: arrivesAt,
    delivered: arrivesAt <= state.clock.epochMin,
  });
  agent.directives = agent.directives.slice(-MAX_DIRECTIVES);
  if (arrivesAt <= state.clock.epochMin) {
    emitEvent(state, events, {
      type: "DIRECTIVE_DELIVERED",
      agentId: agent.agentId,
      h3Index: agent.h3Index,
      summary: `Directive ${env.directiveId} received by ${agent.callsign}`,
    });
  }
  markDirtyAgent(state, agent.agentId);
}

function handleOrbitalPing(
  state: WorldState,
  env: Extract<KernelEnvelope, { type: "ORBITAL_PING" }>,
  events: DomainEvent[],
): void {
  const agent = state.agents[env.agentId];
  if (!agent) {
    return;
  }
  markDirtyAgent(state, agent.agentId);
  emitEvent(state, events, {
    type: "ORBITAL_PING_RECEIVED",
    agentId: agent.agentId,
    h3Index: env.targetH3,
    summary: `Orbital coordinate cue @ h3:${env.targetH3}: ${sanitizeUntrustedText(env.note, 160)}`,
  });
}

function handleDeployUnit(state: WorldState, agent: AgentUnit, nowMs: number, catalogue: CatalogueData, events: DomainEvent[]): void {
  const unit = structuredClone(agent);
  unit.sponsorOperatorTag = maskSponsorOperatorTag(unit.sponsorOperatorTag);
  state.agents[unit.agentId] = unit;
  touchDown(state, unit, unit.h3Index, events);
  leavePodShell(state, unit, catalogue);
  startUplinkGrace(state, unit, nowMs);
  markDirtyAgent(state, unit.agentId);
}
