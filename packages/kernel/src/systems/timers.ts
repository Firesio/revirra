import { emitEvent, markDirtyAgent } from "../helpers/state-utils";
import type { AgentUnit, DomainEvent, ScheduledTimer, WorldState } from "../types/index";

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
  reportFoundryReady(state, agent, events);
}

/** The foundry can make another chassis, never the same one: what the lost core knew is gone with it. */
function reportFoundryReady(state: WorldState, lost: AgentUnit, events: DomainEvent[]): void {
  if (lost.lifecycleState !== "DESTROYED") {
    return;
  }
  emitEvent(state, events, {
    type: "FOUNDRY_CHASSIS_READY",
    targetNodeId: lost.nodeId,
    summary: `Orbital Foundry has a new chassis ready in place of ${lost.callsign} (${lost.serialNumber}), which is lost for good. deploy_chassis sends it down`,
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
