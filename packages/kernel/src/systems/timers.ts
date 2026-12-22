import { allocateId, emitEvent, markDirtyAgent } from "../helpers/state-utils";
import type { AgentUnit, DomainEvent, ScheduledTimer, WorldState } from "../types/index";
import { findNodeAnchorHex } from "./eqa-milestones";

export function runTimerSystem(state: WorldState, nowMs: number, events: DomainEvent[]): void {
  const due = state.timers.filter((t) => t.dueRealMs <= nowMs);
  state.timers = state.timers.filter((t) => t.dueRealMs > nowMs);
  for (const timer of due) {
    resolveTimer(state, timer, events);
  }
  deliverDueDirectives(state, events);
}

function resolveTimer(state: WorldState, timer: ScheduledTimer, events: DomainEvent[]): void {
  const agent = state.agents[timer.agentId];
  if (!agent) {
    return;
  }
  if (timer.kind === "DISCONNECT_GRACE") {
    agent.uplinkLost = true;
    markDirtyAgent(state, agent.agentId);
    return;
  }
  resolveFoundryRebuild(state, agent, events);
}

function resolveFoundryRebuild(state: WorldState, agent: AgentUnit, events: DomainEvent[]): void {
  if (agent.lifecycleState !== "DESTROYED") {
    return;
  }
  agent.serialNumber = allocateId(state, "OF").toUpperCase();
  agent.h3Index = findNodeAnchorHex(state, agent.nodeId) ?? agent.h3Index;
  agent.spawnShieldUntilEpochMin = state.clock.epochMin + 15;
  agent.lifecycleState = "ACTIVE";
  agent.standbyMode = "none";
  agent.standbyUntilEpochMin = null;
  agent.chassis.hullPct = 100;
  agent.chassis.batteryKwh = 12.0;
  agent.chassis.batteryMaxKwh = 12.0;
  agent.chassis.subsystems = {
    power: 1,
    drive: 1,
    manipulator: 1,
    sensors: 1,
    radio: 1,
    thermal: 1,
  };
  markDirtyAgent(state, agent.agentId);
  emitEvent(state, events, {
    type: "FOUNDRY_DROP_COMPLETE",
    agentId: agent.agentId,
    h3Index: agent.h3Index,
    summary: `Orbital Foundry dropped replacement ${agent.serialNumber} for ${agent.callsign}`,
  });
}

function deliverDueDirectives(state: WorldState, events: DomainEvent[]): void {
  for (const agent of Object.values(state.agents)) {
    for (const dir of agent.directives) {
      if (dir.delivered || state.clock.epochMin < dir.arrivesAtEpochMin) {
        continue;
      }
      dir.delivered = true;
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
