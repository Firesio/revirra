import {
  allocateId,
  emitEvent,
  markDirtyAgent,
  pushWakeTrigger,
} from "../helpers/state-utils";
import { findNodeAnchorHex } from "./territory-and-charter";
import type {
  DomainEvent,
  ScheduledTimer,
  WorldState,
} from "../types/index";

export function runTimerSystem(
  state: WorldState,
  nowMs: number,
  events: DomainEvent[],
): void {
  const due: ScheduledTimer[] = [];
  const remaining: ScheduledTimer[] = [];
  for (const timer of state.timers) {
    if (timer.dueRealMs <= nowMs) {
      due.push(timer);
    } else {
      remaining.push(timer);
    }
  }
  state.timers = remaining;
  for (const timer of due) {
    resolveTimer(state, timer, events);
  }
  deliverDueDirectives(state, events);
}

function resolveTimer(
  state: WorldState,
  timer: ScheduledTimer,
  events: DomainEvent[],
): void {
  switch (timer.kind) {
    case "TOUCHDOWN":
      resolveTouchdown(state, timer.agentId, events);
      return;
    case "DISCONNECT_GRACE":
      resolveDisconnectGrace(state, timer.agentId, events);
      return;
    case "FOUNDRY_REBUILD":
      resolveFoundryRebuild(state, timer.agentId, events);
      return;
    case "UTC_ROLLOVER":
      resetDailyQuotas(state, events);
      return;
    case "DIRECTIVE_DELIVERY":
      deliverDueDirectives(state, events);
      return;
  }
}

function resolveTouchdown(
  state: WorldState,
  agentId: string | undefined,
  events: DomainEvent[],
): void {
  const agent = agentId ? state.agents[agentId] : undefined;
  if (!agent || agent.lifecycleState !== "DROPPING") {
    return;
  }
  agent.lifecycleState = "ACTIVE";
  pushWakeTrigger(agent, "W1_BOOT_OR_TOUCHDOWN");
  markDirtyAgent(state, agent.agentId);
  emitEvent(state, events, {
    type: "UNIT_TOUCHDOWN",
    agentId: agent.agentId,
    h3Index: agent.h3Index,
    summary: `${agent.callsign} (${agent.serialNumber}) touched down at h3:${agent.h3Index}`,
  });
}

function resolveDisconnectGrace(
  state: WorldState,
  agentId: string | undefined,
  events: DomainEvent[],
): void {
  const agent = agentId ? state.agents[agentId] : undefined;
  if (!agent) {
    return;
  }
  agent.uplinkLost = true;
  markDirtyAgent(state, agent.agentId);
  if (agent.lifecycleState === "ACTIVE") {
    agent.lifecycleState = "SEALED_STANDBY";
    agent.standbyMode = "sealed";
    emitEvent(state, events, {
      type: "SEALED_STANDBY_ENTERED",
      agentId: agent.agentId,
      h3Index: agent.h3Index,
      summary: `${agent.callsign} entered SEALED_STANDBY after uplink disconnect grace elapsed`,
    });
  }
}

function resolveFoundryRebuild(
  state: WorldState,
  agentId: string | undefined,
  events: DomainEvent[],
): void {
  const agent = agentId ? state.agents[agentId] : undefined;
  if (!agent || agent.lifecycleState !== "DESTROYED") {
    return;
  }
  agent.serialNumber = allocateId(state, "OF").toUpperCase();
  agent.h3Index = findNodeAnchorHex(state, agent.nodeId);
  agent.spawnShieldUntilEpochMin = state.clock.epochMin + 15;
  agent.lifecycleState = "ACTIVE";
  agent.chassis.hullPct = 100;
  agent.chassis.batteryKwh = 12.0;
  agent.chassis.batteryMaxKwh = 12.0;
  agent.auxRetrofits = [null, null];
  agent.inventory = {};
  agent.taskQueue = [];
  agent.chassis.subsystems = {
    power: 1,
    drive: 1,
    manipulator: 1,
    sensors: 1,
    radio: 1,
    thermal: 1,
  };
  pushWakeTrigger(agent, "W1_BOOT_OR_TOUCHDOWN");
  markDirtyAgent(state, agent.agentId);
  emitEvent(state, events, {
    type: "FOUNDRY_DROP_COMPLETE",
    agentId: agent.agentId,
    h3Index: agent.h3Index,
    summary: `Orbital Foundry dropped replacement ${agent.serialNumber} for ${agent.callsign}`,
  });
}

function deliverDueDirectives(
  state: WorldState,
  events: DomainEvent[],
): void {
  for (const agent of Object.values(state.agents)) {
    for (const dir of agent.directives) {
      if (!dir.delivered && state.clock.epochMin >= dir.arrivesAtEpochMin) {
        dir.delivered = true;
        pushWakeTrigger(agent, "W6_SPONSOR_PACKET");
        markDirtyAgent(state, agent.agentId);
        emitEvent(state, events, {
          type: "DIRECTIVE_DELIVERED",
          agentId: agent.agentId,
          h3Index: agent.h3Index,
          summary: `Light-delayed directive ${dir.directiveId} received by ${agent.callsign}`,
        });
      }
    }
  }
}

const DAY_MS = 86_400_000;

/** Refreshes uplink allocations on the first envelope of a new UTC day. */
export function rolloverIfNewUtcDay(
  state: WorldState,
  nowMs: number,
  events: DomainEvent[],
): void {
  const today = Math.floor(nowMs / DAY_MS);
  const last = state.quotaDayUtc;
  state.quotaDayUtc = Math.max(today, last ?? today);
  if (last !== undefined && today > last) {
    resetDailyQuotas(state, events);
  }
}

export function resetDailyQuotas(
  state: WorldState,
  events: DomainEvent[],
): void {
  for (const agent of Object.values(state.agents)) {
    agent.uplinkQuota.turnsUsedToday = 0;
    agent.uplinkQuota.tokensUsedToday = 0;
    agent.uplinkQuota.reservedTurns = 0;
    agent.uplinkQuota.reservedTokens = 0;
    if (agent.lifecycleState === "BLACKOUT") {
      agent.lifecycleState = "ACTIVE";
      pushWakeTrigger(agent, "W1_BOOT_OR_TOUCHDOWN");
    }
    markDirtyAgent(state, agent.agentId);
  }
  emitEvent(state, events, {
    type: "ORBITAL_PASS_ACQUIRED",
    summary: "Daily orbital uplink allocation window refreshed",
  });
}
