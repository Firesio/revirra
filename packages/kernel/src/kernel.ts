import { createDefaultChannelRegistry } from "./channels/index";
import { executeCommandBatch } from "./commands/index";
import {
  allocateId,
  cloneWorldState,
  emitEvent,
  markDirtyAgent,
  maskSponsorOperatorTag,
  pushWakeTrigger,
  sanitizeUntrustedText,
} from "./helpers/state-utils";
import {
  resetDailyQuotas,
  runChassisTaskAndFirmwareSystem,
  runClockAndEventSystem,
  runPowerAndStructureSystem,
  runProjectionAndFlushSystem,
  runSpilloverAndBiosphereSystem,
  runTerritoryAndCharterSystem,
  runTimerSystem,
  runWakeEvaluationSystem,
} from "./systems/index";
import type {
  AgentId,
  AgentUnit,
  CatalogueData,
  CommandExecutionResult,
  DomainEvent,
  KernelEnvelope,
  KernelPorts,
  StepResult,
  WakeDecision,
  WorldState,
} from "./types/index";

const DISCONNECT_GRACE_MS = 10 * 60 * 1000;
const DEFAULT_CHANNEL_REGISTRY = createDefaultChannelRegistry();

export function stepKernel(
  prevState: WorldState,
  envelope: KernelEnvelope,
  catalogue: CatalogueData,
  ports?: KernelPorts,
): StepResult {
  const state = cloneWorldState(prevState);
  state.dirtyCells = [];
  state.dirtyAgents = [];
  state.dirtyStructures = [];
  const events: DomainEvent[] = [];

  if (envelope.type === "SUBTICK") {
    const wakes = handleSubtick(
      state,
      envelope.nowMs,
      envelope.deltaRealSec ?? 15,
      catalogue,
      events,
      ports,
    );
    return { state, events, wakes, commandResults: [] };
  }
  const commandResults = handleExternalEnvelope(state, envelope, catalogue, events, ports);
  runProjectionAndFlushSystem(state, events, ports);
  const wakes = runWakeEvaluationSystem(state, envelope.nowMs, catalogue, events, ports);
  return { state, events, wakes, commandResults };
}

function handleSubtick(
  state: WorldState,
  nowMs: number,
  deltaRealSec: number,
  catalogue: CatalogueData,
  events: DomainEvent[],
  ports?: KernelPorts,
): WakeDecision[] {
  const stepMin = Math.max(1, Math.round((deltaRealSec / 15) * 3));
  const dtHours = stepMin / 60;
  runClockAndEventSystem(state, nowMs, deltaRealSec, catalogue, events);
  runTimerSystem(state, nowMs, events);
  const powerOut = runPowerAndStructureSystem(
    state,
    dtHours,
    catalogue,
    DEFAULT_CHANNEL_REGISTRY,
    events,
  );
  runSpilloverAndBiosphereSystem(state, dtHours, powerOut.emissions, catalogue, events);
  runChassisTaskAndFirmwareSystem(state, stepMin, nowMs, powerOut.hexPools, catalogue, events);
  runTerritoryAndCharterSystem(state, events);
  runProjectionAndFlushSystem(state, events, ports);
  return runWakeEvaluationSystem(state, nowMs, catalogue, events, ports);
}

function handleExternalEnvelope(
  state: WorldState,
  env: Exclude<KernelEnvelope, { type: "SUBTICK" }>,
  catalogue: CatalogueData,
  events: DomainEvent[],
  ports?: KernelPorts,
): CommandExecutionResult[] {
  if (env.type === "SUBMIT_TURN_RESULT") {
    return handleSubmitTurnResult(state, env, catalogue, events, ports);
  }
  if (env.type === "COMMAND_BATCH") {
    const agent = state.agents[env.agentId];
    return agent
      ? executeCommandBatch(state, agent, env.toolCalls, {
          catalogue,
          nowMs: env.nowMs,
          events,
          ports,
        })
      : [];
  }
  dispatchLifecycleOrSponsorEnvelope(state, env, events);
  return [];
}

function dispatchLifecycleOrSponsorEnvelope(
  state: WorldState,
  env: Exclude<
    KernelEnvelope,
    { type: "SUBTICK" } | { type: "SUBMIT_TURN_RESULT" } | { type: "COMMAND_BATCH" }
  >,
  events: DomainEvent[],
): void {
  switch (env.type) {
    case "SPONSOR_DIRECTIVE":
      handleSponsorDirective(state, env, events);
      return;
    case "ORBITAL_PING":
      handleOrbitalPing(state, env, events);
      return;
    case "CLIENT_DISCONNECTED":
      handleClientDisconnected(state, env.agentId, env.nowMs, events);
      return;
    case "CLIENT_RECONNECTED":
      handleClientReconnected(state, env.agentId, env.nowMs, events);
      return;
    case "UTC_ROLLOVER":
      resetDailyQuotas(state, events);
      return;
    case "DEPLOY_UNIT":
      handleDeployUnit(state, env.agent, env.dropDelaySec, env.nowMs, events);
      return;
    case "INTRODUCE_COMPLETE":
      handleIntroduceComplete(state, env, events);
      return;
  }
}

function handleSubmitTurnResult(
  state: WorldState,
  env: Extract<KernelEnvelope, { type: "SUBMIT_TURN_RESULT" }>,
  catalogue: CatalogueData,
  events: DomainEvent[],
  ports?: KernelPorts,
): CommandExecutionResult[] {
  const agent = state.agents[env.agentId];
  if (!agent || agent.wakeLock.nonce !== env.wakeNonce) {
    return [];
  }
  const reservedTokens = agent.wakeLock.reservedTokens;
  agent.wakeLock = { nonce: null, inFlightUntilMs: 0, reservedTokens: 0 };
  agent.uplinkQuota.reservedTurns = Math.max(0, agent.uplinkQuota.reservedTurns - 1);
  agent.uplinkQuota.reservedTokens = Math.max(0, agent.uplinkQuota.reservedTokens - reservedTokens);
  agent.uplinkQuota.turnsUsedToday += 1;
  agent.uplinkQuota.tokensUsedToday += Math.max(0, env.tokensUsed);
  agent.rfInboxBuffer = [];
  agent.pendingEvents = [];
  markDirtyAgent(state, agent.agentId);
  return executeCommandBatch(state, agent, env.toolCalls, {
    catalogue,
    nowMs: env.nowMs,
    events,
    ports,
  });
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
  if (arrivesAt <= state.clock.epochMin) {
    pushWakeTrigger(agent, "W6_SPONSOR_PACKET");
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
  pushWakeTrigger(agent, "W6_SPONSOR_PACKET");
  markDirtyAgent(state, agent.agentId);
  emitEvent(state, events, {
    type: "ORBITAL_PING_RECEIVED",
    agentId: agent.agentId,
    h3Index: env.targetH3,
    summary: `Orbital coordinate cue @ h3:${env.targetH3}: ${sanitizeUntrustedText(env.note, 160)}`,
  });
}

function handleClientDisconnected(
  state: WorldState,
  agentId: AgentId,
  nowMs: number,
  events: DomainEvent[],
): void {
  const agent = state.agents[agentId];
  if (!agent) {
    return;
  }
  agent.uplinkLost = true;
  state.timers.push({
    timerId: allocateId(state, "tmr"),
    kind: "DISCONNECT_GRACE",
    dueRealMs: nowMs + DISCONNECT_GRACE_MS,
    agentId,
  });
  markDirtyAgent(state, agentId);
  emitEvent(state, events, {
    type: "UPLINK_DISCONNECTED",
    agentId,
    h3Index: agent.h3Index,
    summary: `${agent.callsign} vertical link dropped — 10 min grace window started`,
  });
}

function handleClientReconnected(
  state: WorldState,
  agentId: AgentId,
  nowMs: number,
  events: DomainEvent[],
): void {
  const agent = state.agents[agentId];
  if (!agent) {
    return;
  }
  agent.uplinkLost = false;
  agent.lastClientSeenMs = nowMs;
  state.timers = state.timers.filter(
    (t) => !(t.kind === "DISCONNECT_GRACE" && t.agentId === agentId),
  );
  if (agent.lifecycleState === "SEALED_STANDBY") {
    agent.lifecycleState = "ACTIVE";
    agent.standbyMode = "none";
    pushWakeTrigger(agent, "W1_BOOT_OR_TOUCHDOWN");
  }
  markDirtyAgent(state, agentId);
  emitEvent(state, events, {
    type: "UPLINK_RECONNECTED",
    agentId,
    h3Index: agent.h3Index,
    summary: `${agent.callsign} vertical uplink restored`,
  });
}

function handleDeployUnit(
  state: WorldState,
  agent: AgentUnit,
  dropDelaySec: number,
  nowMs: number,
  events: DomainEvent[],
): void {
  const unit = structuredClone(agent);
  unit.sponsorOperatorTag = maskSponsorOperatorTag(unit.sponsorOperatorTag);
  state.agents[unit.agentId] = unit;
  if (unit.lifecycleState === "INTRODUCING") {
    pushWakeTrigger(unit, "W1_BOOT_OR_TOUCHDOWN");
  } else if (unit.lifecycleState === "DROPPING") {
    state.timers.push({
      timerId: allocateId(state, "tmr"),
      kind: "TOUCHDOWN",
      dueRealMs: nowMs + Math.max(1, dropDelaySec) * 1000,
      agentId: unit.agentId,
    });
  }
  markDirtyAgent(state, unit.agentId);
  emitEvent(state, events, {
    type: "UNIT_DEPLOYED",
    agentId: unit.agentId,
    h3Index: unit.h3Index,
    summary: `${unit.callsign} staged in state ${unit.lifecycleState}`,
  });
}

function handleIntroduceComplete(
  state: WorldState,
  env: Extract<KernelEnvelope, { type: "INTRODUCE_COMPLETE" }>,
  events: DomainEvent[],
): void {
  const agent = state.agents[env.agentId];
  if (!agent || agent.lifecycleState !== "INTRODUCING") {
    return;
  }
  agent.callsign = env.callsign.slice(0, 24);
  agent.lifecycleState = "DROPPING";
  state.timers.push({
    timerId: allocateId(state, "tmr"),
    kind: "TOUCHDOWN",
    dueRealMs: env.nowMs + Math.max(1, env.dropDelaySec) * 1000,
    agentId: agent.agentId,
  });
  markDirtyAgent(state, agent.agentId);
  emitEvent(state, events, {
    type: "DROP_POD_LAUNCHED",
    agentId: agent.agentId,
    h3Index: agent.h3Index,
    summary: `${agent.callsign} pod released: ${sanitizeUntrustedText(env.intent, 120)}`,
  });
}
