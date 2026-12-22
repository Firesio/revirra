import {
  allocateId,
  clamp,
  emitEvent,
  isNodeAuthorizedForStructure,
  markDirtyAgent,
  pushWakeTrigger,
} from "../helpers/state-utils";
import type { AgentUnit, DomainEvent, WorldState } from "../types/index";

const SOS_THROTTLE_MIN = 60;
const SHELTER_AUTO_CHARGE_KWH_PER_H = 0.8;
const SHELTER_AUTO_REPAIR_PCT_PER_H = 2.0;

export function maybeEmitNodeSosBeacon(
  state: WorldState,
  agent: AgentUnit,
  batteryPct: number,
  nowMs: number,
  reason: string,
  events: DomainEvent[],
): void {
  const last = agent.lastSosEpochMin;
  if (last !== undefined && state.clock.epochMin - last < SOS_THROTTLE_MIN) {
    return;
  }
  agent.lastSosEpochMin = state.clock.epochMin;
  const msg = `[SOS] ${agent.callsign} ${reason} @ h3:${agent.h3Index} (batt ${batteryPct.toFixed(0)}%, hull ${agent.chassis.hullPct.toFixed(0)}%)`;
  const delivered = pushSosToNodePeers(state, agent, msg, nowMs);
  markDirtyAgent(state, agent.agentId);
  emitEvent(state, events, {
    type: "NODE_SOS_BEACON",
    agentId: agent.agentId,
    h3Index: agent.h3Index,
    summary: msg,
    data: { nodeId: agent.nodeId, recipients: delivered },
  });
}

function pushSosToNodePeers(
  state: WorldState,
  sender: AgentUnit,
  message: string,
  nowMs: number,
): number {
  let delivered = 0;
  for (const peer of Object.values(state.agents)) {
    if (
      peer.agentId === sender.agentId ||
      peer.nodeId !== sender.nodeId ||
      peer.lifecycleState === "DESTROYED"
    ) {
      continue;
    }
    peer.rfInboxBuffer.push({
      packetId: allocateId(state, "rf"),
      fromAgentId: sender.agentId,
      fromCallsign: sender.callsign,
      scope: "node",
      channel: "node",
      message,
      epochMin: state.clock.epochMin,
      realTimeMs: nowMs,
      bearingDeg: 0,
      signalStrength: 1.0,
      addressed: true,
      piggybackOnly: false,
      urgent: true,
    });
    markDirtyAgent(state, peer.agentId);
    delivered += 1;
  }
  return delivered;
}

export function applyShelterAutoMaintenance(
  state: WorldState,
  agent: AgentUnit,
  dtHours: number,
  batteryMaxKwh: number,
): void {
  const hasTier2Shelter = Object.values(state.structures).some(
    (s) =>
      s.h3Index === agent.h3Index &&
      s.status === "OPERATIONAL" &&
      s.template === "shelter_repair_bay" &&
      s.tier >= 2 &&
      isNodeAuthorizedForStructure(agent, s),
  );
  if (!hasTier2Shelter) {
    return;
  }
  agent.chassis.batteryKwh = clamp(
    agent.chassis.batteryKwh + SHELTER_AUTO_CHARGE_KWH_PER_H * dtHours,
    0,
    batteryMaxKwh,
  );
  agent.chassis.hullPct = clamp(
    agent.chassis.hullPct + SHELTER_AUTO_REPAIR_PCT_PER_H * dtHours,
    0,
    100,
  );
  if (agent.lifecycleState === "SHUTDOWN" && agent.chassis.batteryKwh > 0.5) {
    agent.lifecycleState = "ACTIVE";
    pushWakeTrigger(agent, "W1_BOOT_OR_TOUCHDOWN");
  }
  markDirtyAgent(state, agent.agentId);
}
