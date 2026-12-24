/** What a radio relay keeps of the public calls it sent on, for those who come within its reach later. */

import type { AgentUnit, CatalogueData, HexCell, KeptCall, RfPacket, StructureInstance, WorldState } from "../types/index";
import { bearingDegrees } from "./hex-math";
import { addHearers } from "./place-marks";
import { carries, hopDistanceKm, reachKm, relayAntenna, relayChannel, type RfHop } from "./rf-reach";
import { allocateId, canNodeAccessStructure, markDirtyStructure } from "./state-utils";
import { pushRfPacket } from "./unit-buffers";

const MAX_KEPT = 12;
/** One talkative sender does not push everybody else out. */
const MAX_KEPT_PER_SENDER = 4;

export type SaidOnAir = Pick<KeptCall, "fromAgentId" | "fromCallsign" | "message" | "sharedH3" | "isDistress">;

/** Every relay the call went over keeps it, with the names of those who have it already. */
export function keepOnRelays(state: WorldState, hops: readonly RfHop[], said: SaidOnAir, heardBy: readonly string[]): void {
  for (const { relayId } of hops) {
    const relay = relayId === undefined ? undefined : state.structures[relayId];
    if (!relay) continue;
    const kept = (relay.keptCalls ?? []).filter((c) => !(said.isDistress && c.isDistress && c.fromAgentId === said.fromAgentId));
    const ofSender = kept.filter((c) => c.fromAgentId === said.fromAgentId);
    const crowdedOut = ofSender.length >= MAX_KEPT_PER_SENDER ? ofSender[0] : undefined;
    const call: KeptCall = { ...said, epochMin: state.clock.epochMin, heardBy: [said.fromAgentId, ...heardBy] };
    relay.keptCalls = [...kept.filter((c) => c !== crowdedOut), call].slice(-MAX_KEPT);
    markDirtyStructure(state, relay.structureId);
  }
}

/** Old calls are forgotten; the rest go to whoever is within reach now and has not had them. */
export function replayKeptCalls(state: WorldState, nowMs: number, catalogue: CatalogueData): void {
  for (const relay of Object.values(state.structures)) {
    if (!relay.keptCalls?.length) continue;
    const oldest = state.clock.epochMin - (relayChannel(relay, catalogue)?.keepsHours ?? 0) * 60;
    if (relay.keptCalls.some((c) => c.epochMin < oldest)) {
      relay.keptCalls = relay.keptCalls.filter((c) => c.epochMin >= oldest);
      markDirtyStructure(state, relay.structureId);
    }
    const hop = relayAntenna(state, relay, catalogue);
    if (hop) replayFrom(state, relay, hop, nowMs);
  }
}

function replayFrom(state: WorldState, relay: StructureInstance, hop: RfHop, nowMs: number): void {
  for (const unit of Object.values(state.agents)) {
    const cell = state.cells[unit.h3Index];
    if (!cell || unit.transit || unit.lifecycleState === "DESTROYED" || !canNodeAccessStructure(unit, relay) || !carries(hop, cell)) continue;
    for (const call of relay.keptCalls ?? []) {
      if (!call.heardBy.includes(unit.agentId)) handOver(state, unit, call, { relay, hop, cell }, nowMs);
    }
  }
}

function handOver(state: WorldState, unit: AgentUnit, call: KeptCall, { relay, hop, cell }: { relay: StructureInstance; hop: RfHop; cell: HexCell }, nowMs: number): void {
  // Another relay may have kept the same call.
  for (const s of Object.values(state.structures)) {
    for (const same of s.keptCalls ?? []) {
      if (same.fromAgentId !== call.fromAgentId || same.epochMin !== call.epochMin || same.message !== call.message || same.heardBy.includes(unit.agentId)) continue;
      same.heardBy.push(unit.agentId);
      markDirtyStructure(state, s.structureId);
    }
  }
  const packet: RfPacket = {
    packetId: allocateId(state, "rf"),
    fromAgentId: call.fromAgentId,
    fromCallsign: call.fromCallsign,
    scope: "regional",
    channel: "public",
    message: call.message,
    epochMin: call.epochMin,
    realTimeMs: nowMs,
    bearingDeg: Math.round(bearingDegrees(cell.lat, cell.lon, hop.cell.lat, hop.cell.lon)),
    signalStrength: Number(Math.max(0.1, 1 - hopDistanceKm(hop, cell) / Math.max(reachKm(hop, cell), 0.1)).toFixed(2)),
    addressed: call.message.toUpperCase().includes(unit.callsign.toUpperCase()),
    viaRelay: relay.structureId,
    ...(call.sharedH3 ? { sharedH3: call.sharedH3 } : {}),
  };
  pushRfPacket(state, unit, packet);
  addHearers(state, call, unit.nodeId);
}
