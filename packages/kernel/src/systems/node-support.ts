import { drawLocalBusKwh } from "../helpers/cell-bus";
import {
  allocateId,
  clamp,
  emitEvent,
  isNodeAuthorizedForStructure,
  markDirtyAgent,
} from "../helpers/state-utils";
import { pushRfPacket } from "../helpers/unit-buffers";
import { radiateDistress } from "../commands/class1-rf";
import type { AgentUnit, CatalogueData, DomainEvent, WorldState } from "../types/index";

const SOS_THROTTLE_MIN = 60;
const SHELTER_AUTO_CHARGE_KWH_PER_H = 0.8;
const SHELTER_AUTO_REPAIR_PCT_PER_H = 2.0;
const SHELTER_REPAIR_KWH_PER_PCT = 0.1;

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

/** A flat chassis is not silent: its beacon calls its own node and whoever is near, until somebody charges it. */
export function callFromTheDark(state: WorldState, agent: AgentUnit, nowMs: number, catalogue: CatalogueData, events: DomainEvent[]): void {
  const { sosEveryMin, restartKwh } = catalogue.power;
  if (agent.lastSosEpochMin !== undefined && state.clock.epochMin - agent.lastSosEpochMin < sosEveryMin) return;
  maybeEmitNodeSosBeacon(state, agent, 0, nowMs, "SHUTDOWN (0% battery)", events);
  const call = `[SOS] ${agent.callsign} of NODE:${agent.nodeId} shut down @ h3:${agent.h3Index}, hull ${agent.chassis.hullPct.toFixed(0)}%, core restarts at ${String(restartKwh)} kWh`;
  radiateDistress(state, agent, call, catalogue, nowMs, events);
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
    pushRfPacket(state, peer, {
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
    delivered += 1;
  }
  return delivered;
}

/** The bay's tools run on the power of the cell: without current nothing is mended. */
function mendHull(state: WorldState, agent: AgentUnit, dtHours: number, catalogue: CatalogueData): void {
  const wantedPct = Math.min(100 - agent.chassis.hullPct, SHELTER_AUTO_REPAIR_PCT_PER_H * dtHours);
  if (wantedPct <= 0) return;
  const drawnKwh = drawLocalBusKwh(state, agent, agent.h3Index, wantedPct * SHELTER_REPAIR_KWH_PER_PCT, catalogue);
  agent.chassis.hullPct = clamp(agent.chassis.hullPct + drawnKwh / SHELTER_REPAIR_KWH_PER_PCT, 0, 100);
}

/** An MK-II shelter looks after those of its own and its guests who hold a place in it, from the power bus of its cell. */
export function applyShelterAutoMaintenance(
  state: WorldState,
  agent: AgentUnit,
  dtHours: number,
  batteryMaxKwh: number,
  catalogue: CatalogueData,
): void {
  const hasTier2Shelter = Object.values(state.structures).some(
    (s) =>
      s.structureId === agent.shelteredIn &&
      s.status === "OPERATIONAL" &&
      s.tier >= 2 &&
      isNodeAuthorizedForStructure(agent, s),
  );
  if (!hasTier2Shelter) {
    return;
  }
  mendHull(state, agent, dtHours, catalogue);
  const room = Math.max(0, batteryMaxKwh - agent.chassis.batteryKwh);
  agent.chassis.batteryKwh += drawLocalBusKwh(state, agent, agent.h3Index, Math.min(room, SHELTER_AUTO_CHARGE_KWH_PER_H * dtHours), catalogue);
  markDirtyAgent(state, agent.agentId);
}
