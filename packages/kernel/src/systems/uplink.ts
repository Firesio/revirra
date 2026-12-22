/**
 * The link between a chassis and its owner's agent. Silence never strands work: an unlinked
 * chassis finishes its queue and its firmware rules, then seals so an unattended sector can rest.
 */

import { allocateId, emitEvent, markDirtyAgent } from "../helpers/state-utils";
import type { AgentUnit, DomainEvent, WorldState } from "../types/index";

const DISCONNECT_GRACE_MS = 10 * 60 * 1000;

export function startUplinkGrace(state: WorldState, agent: AgentUnit, nowMs: number): void {
  state.timers = state.timers.filter(
    (t) => !(t.kind === "DISCONNECT_GRACE" && t.agentId === agent.agentId),
  );
  state.timers.push({
    timerId: allocateId(state, "tmr"),
    kind: "DISCONNECT_GRACE",
    dueRealMs: nowMs + DISCONNECT_GRACE_MS,
    agentId: agent.agentId,
  });
}

export function relinkNode(state: WorldState, nodeId: string, nowMs: number, events: DomainEvent[]): void {
  for (const agent of Object.values(state.agents)) {
    if (agent.nodeId === nodeId && agent.lifecycleState !== "DESTROYED") {
      relinkChassis(state, agent, nowMs, events);
    }
  }
}

function relinkChassis(state: WorldState, agent: AgentUnit, nowMs: number, events: DomainEvent[]): void {
  startUplinkGrace(state, agent, nowMs);
  markDirtyAgent(state, agent.agentId);
  if (!agent.uplinkLost) {
    return;
  }
  agent.uplinkLost = false;
  dropUplinkLossTasks(agent);
  // Only a seal caused by silence is lifted; a commanded sealed standby stays.
  if (agent.lifecycleState === "SEALED_STANDBY" && agent.taskQueue[0]?.input.tool !== "standby") {
    agent.lifecycleState = "ACTIVE";
    agent.standbyMode = "none";
    agent.standbyUntilEpochMin = null;
  }
  emitEvent(state, events, {
    type: "UPLINK_RECONNECTED",
    agentId: agent.agentId,
    h3Index: agent.h3Index,
    summary: `${agent.callsign} vertical uplink restored`,
  });
}

function dropUplinkLossTasks(agent: AgentUnit): void {
  const ruleIds = agent.standingOrders.filter((r) => r.condition === "uplink_lost").map((r) => r.id);
  agent.taskQueue = agent.taskQueue.filter(
    (task) => !ruleIds.some((id) => task.taskId.startsWith(`so_${id}_`)),
  );
}

export function sealUnlinkedWhenIdle(state: WorldState, agent: AgentUnit, events: DomainEvent[]): void {
  if (!agent.uplinkLost || agent.lifecycleState !== "ACTIVE" || agent.taskQueue.length > 0) {
    return;
  }
  agent.lifecycleState = "SEALED_STANDBY";
  agent.standbyMode = "sealed";
  markDirtyAgent(state, agent.agentId);
  emitEvent(state, events, {
    type: "SEALED_STANDBY_ENTERED",
    agentId: agent.agentId,
    h3Index: agent.h3Index,
    summary: `${agent.callsign} sealed itself: uplink silent and no work left`,
  });
}
