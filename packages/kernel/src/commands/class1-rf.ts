import { computeChassisStats } from "../helpers/chassis-math";
import { bearingDegrees, haversineKm } from "../helpers/hex-math";
import { markPlaces } from "../helpers/place-marks";
import { keepOnRelays } from "../helpers/relay-memory";
import { carries, hopDistanceKm, hopHeardAt, ownAntenna, planHops, reachKm, type RfHop } from "../helpers/rf-reach";
import {
  allocateId,
  emitEvent,
  markDirtyAgent,
  sanitizeUntrustedText,
} from "../helpers/state-utils";
import { pushRfPacket } from "../helpers/unit-buffers";
import type {
  AgentUnit,
  CatalogueData,
  CommandExecutionResult,
  DomainEvent,
  ListenInput,
  RfPacket,
  TransmitInput,
  WorldState,
} from "../types/index";
import { buildRfEventData, resolveSharedH3, sharedH3Field } from "./rf-share";

import {
  describeBeacon,
  handleNodeBackplaneTransmit,
  handleOrbitalBeaconTransmit,
} from "./class1-rf-network";

const MAX_TUNED_CHANNELS = 8;

export function handleTransmit(
  state: WorldState,
  agent: AgentUnit,
  input: TransmitInput,
  catalogue: CatalogueData,
  nowMs: number,
  events: DomainEvent[],
): CommandExecutionResult {
  if (input.scope === "node") {
    return handleNodeBackplaneTransmit(state, agent, input, nowMs, events);
  }
  if (input.scope === "orbital_beacon") {
    return handleOrbitalBeaconTransmit(state, agent, input, nowMs, events);
  }
  return handleVhfTransmit(state, agent, input.scope, input, catalogue, nowMs, events);
}

function handleVhfTransmit(
  state: WorldState,
  agent: AgentUnit,
  vhfScope: "local" | "regional",
  input: TransmitInput,
  catalogue: CatalogueData,
  nowMs: number,
  events: DomainEvent[],
): CommandExecutionResult {
  const stats = computeChassisStats(agent, catalogue);
  const channel = vhfScope === "local" ? "local" : (input.channel ?? "public");
  const powerCost = vhfScope === "local" ? 0.002 : 0.025 * stats.rfPowerMult;
  agent.chassis.batteryKwh = Math.max(0, agent.chassis.batteryKwh - powerCost);
  markDirtyAgent(state, agent.agentId);
  const hops = planHops(state, agent, vhfScope, stats.rfRangeKm, catalogue);
  const cleanMsg = sanitizeUntrustedText(input.message, 280);
  const sharedH3 = resolveSharedH3(state, input.shareH3);
  const deliveredTo = deliverRfToPeers(state, agent, { scope: vhfScope, channel, message: cleanMsg, hops, nowMs, sharedH3 });
  markPlaces(state, agent, { text: cleanMsg, cells: sharedH3, isInternal: false, heardBy: deliveredTo });
  if (channel === "public") keepOnRelays(state, hops, { fromAgentId: agent.agentId, fromCallsign: agent.callsign, message: cleanMsg, ...sharedH3Field(sharedH3) }, deliveredTo);
  emitEvent(state, events, {
    type: "RF_TRANSMITTED",
    agentId: agent.agentId,
    h3Index: agent.h3Index,
    summary: `${agent.callsign} TX [${channel}]: ${cleanMsg}`,
    data: buildRfEventData({ scope: vhfScope, channel, message: cleanMsg, recipientIds: deliveredTo, sharedH3 }),
  });
  return {
    tool: "transmit",
    ok: true,
    summary: `[RF_TX] ${vhfScope}/${channel} radiated (${describeHops(hops)}): ${describeReceipts(state, agent, deliveredTo, hops)}`,
    data: { rangeKm: Number(Math.max(0, ...hops.map((hop) => hop.levelKm)).toFixed(1)), recipients: deliveredTo.length },
  };
}

/** What a flat chassis still radiates to other nodes within reach of its antenna. */
export function radiateDistress(state: WorldState, agent: AgentUnit, message: string, catalogue: CatalogueData, nowMs: number, events: DomainEvent[]): void {
  const hops = planHops(state, agent, "regional", computeChassisStats(agent, catalogue).rfRangeKm, catalogue);
  const recipientIds = deliverRfToPeers(state, agent, { scope: "regional", channel: "public", message, hops, nowMs, sharedH3: [], isBeacon: true });
  keepOnRelays(state, hops, { fromAgentId: agent.agentId, fromCallsign: agent.callsign, message, isDistress: true }, recipientIds);
  emitEvent(state, events, {
    type: "RF_TRANSMITTED",
    agentId: agent.agentId,
    h3Index: agent.h3Index,
    summary: `${agent.callsign} TX [public]: ${message}`,
    data: buildRfEventData({ scope: "regional", channel: "public", message, recipientIds, sharedH3: [] }),
  });
}

function describeHops(hops: readonly RfHop[]): string {
  const [own, ...relays] = hops;
  const sentOn = relays.map((hop) => `radio_relay ${hop.relayId ?? ""} over ${hop.levelKm.toFixed(1)} km`);
  if (own?.isShort) return `${own.levelKm.toFixed(1)} km`;
  return `${(own?.levelKm ?? 0).toFixed(1)} km over flat ground${sentOn.length > 0 ? `, sent on by ${sentOn.join(" and ")}` : ""}`;
}

/** Receivers acknowledge by themselves: how many did, never who. A shut-down one keeps silent. */
function describeReceipts(state: WorldState, sender: AgentUnit, unitIds: readonly string[], [own]: readonly RfHop[]): string {
  const answered = unitIds.flatMap((id) => state.agents[id] ?? []).filter((peer) => peer.lifecycleState !== "SHUTDOWN");
  const mates = answered.filter((peer) => peer.nodeId === sender.nodeId).length;
  const others = answered.length - mates;
  const count = answered.length === 0 ? "no receiver answered" : `received by ${String(mates)} of your own chassis and ${String(others)} of other nodes`;
  return others > 0 || own?.isShort ? count : `${count}. No other node has a receiver in reach; ${describeBeacon(state, sender.nodeId)}`;
}

interface RfBroadcast {
  readonly scope: "local" | "regional";
  readonly channel: string;
  readonly message: string;
  readonly hops: readonly RfHop[];
  readonly nowMs: number;
  readonly sharedH3: readonly string[];
  /** Its own node hears it on the backplane already, and nobody answers a beacon. */
  readonly isBeacon?: boolean;
}

function peerListensOn(peer: AgentUnit, channel: string): boolean {
  return (
    channel === "local" ||
    channel === "public" ||
    peer.tunedChannels.includes(channel)
  );
}

function isAddressedTo(peer: AgentUnit, bc: RfBroadcast): boolean {
  return (
    bc.scope === "local" ||
    bc.channel !== "public" ||
    bc.message.toUpperCase().includes(peer.callsign.toUpperCase())
  );
}

function buildPacket(
  state: WorldState,
  sender: AgentUnit,
  peer: AgentUnit,
  bc: RfBroadcast,
  hop: RfHop,
): RfPacket {
  const from = hop.cell;
  const to = state.cells[peer.h3Index] ?? from;
  const bearing = bearingDegrees(to.lat, to.lon, from.lat, from.lon);
  return {
    packetId: allocateId(state, "rf"),
    fromAgentId: sender.agentId,
    fromCallsign: sender.callsign,
    scope: bc.scope,
    channel: bc.channel,
    message: bc.message,
    epochMin: state.clock.epochMin,
    realTimeMs: bc.nowMs,
    bearingDeg: Math.round(bearing),
    signalStrength: Number(Math.max(0.1, 1 - hopDistanceKm(hop, to) / Math.max(reachKm(hop, to), 0.1)).toFixed(2)),
    addressed: isAddressedTo(peer, bc),
    ...(hop.relayId ? { viaRelay: hop.relayId } : {}),
    ...sharedH3Field(bc.sharedH3),
  };
}

function deliverRfToPeers(
  state: WorldState,
  sender: AgentUnit,
  bc: RfBroadcast,
): string[] {
  const origin = state.cells[sender.h3Index];
  if (!origin) {
    return [];
  }
  const delivered: string[] = [];
  for (const peer of Object.values(state.agents)) {
    const peerCell = state.cells[peer.h3Index];
    if (
      !peerCell ||
      peer.agentId === sender.agentId ||
      peer.lifecycleState === "DESTROYED" ||
      !peerListensOn(peer, bc.channel) ||
      (bc.isBeacon && peer.nodeId === sender.nodeId)
    ) {
      continue;
    }
    const inLocalRing = bc.scope === "local" && (peer.h3Index === sender.h3Index || origin.neighbors.includes(peer.h3Index));
    const hop = inLocalRing ? bc.hops[0] : hopHeardAt(bc.hops, peerCell);
    if (!hop) {
      continue;
    }
    const packet = buildPacket(state, sender, peer, bc, hop);
    pushRfPacket(state, peer, packet);
    delivered.push(peer.agentId);
    if (!bc.isBeacon) replyOfflineCarrier(state, sender, peer, bc);
  }
  return delivered;
}

function replyOfflineCarrier(
  state: WorldState,
  sender: AgentUnit,
  peer: AgentUnit,
  bc: RfBroadcast,
): void {
  if (peer.lifecycleState !== "SEALED_STANDBY" && !peer.uplinkLost) {
    return;
  }
  pushRfPacket(state, sender, {
    packetId: allocateId(state, "rf"),
    fromAgentId: peer.agentId,
    fromCallsign: peer.callsign,
    scope: bc.scope,
    channel: bc.channel,
    message: "[CARRIER: FIRMWARE STANDBY — CORE UPLINK OFFLINE]",
    epochMin: state.clock.epochMin,
    realTimeMs: bc.nowMs,
    bearingDeg: 0,
    signalStrength: 0.5,
    addressed: true,
    carrierOffline: true,
  });
}

export function handleListen(
  state: WorldState,
  agent: AgentUnit,
  input: ListenInput,
  catalogue: CatalogueData,
): CommandExecutionResult {
  const stats = computeChassisStats(agent, catalogue);
  agent.chassis.batteryKwh = Math.max(0, agent.chassis.batteryKwh - 0.005 * stats.rfPowerMult);
  markDirtyAgent(state, agent.agentId);
  if (input.channel === "scan") {
    const carriers = scanNearbyCarriers(state, agent, ownAntenna(state, agent, stats.rfRangeKm));
    const detail = carriers
      .map((c) => `brg ${String(c["bearingDeg"])}° ${String(c["signalDbm"])} dBm [${String(c["channelHint"])}]${c["offlineBeacon"] ? " OFFLINE" : ""}`)
      .join(", ");
    const summary = carriers.length > 0 ? `[RF_SCAN] ${carriers.length === 1 ? "1 carrier" : `${String(carriers.length)} carriers`}: ${detail}` : "[RF_SCAN] no carrier in range";
    return {
      tool: "listen",
      ok: true,
      summary,
      data: { carriers },
    };
  }
  const others = agent.tunedChannels.filter((c) => c !== input.channel);
  agent.tunedChannels = [...others, input.channel.slice(0, 32)].slice(-MAX_TUNED_CHANNELS);
  return {
    tool: "listen",
    ok: true,
    summary: `[RF_TUNED] receiver latched to ${input.channel}`,
  };
}

/** Free-space loss of a 5 W carrier in the 400 MHz band. */
function receivedDbm(distKm: number): number {
  return Math.round(37 - (32.4 + 20 * Math.log10(400) + 20 * Math.log10(Math.max(distKm, 0.05))));
}

function scanNearbyCarriers(
  state: WorldState,
  agent: AgentUnit,
  antenna: RfHop | undefined,
): Array<Record<string, string | number | boolean>> {
  const origin = state.cells[agent.h3Index];
  if (!origin || !antenna) {
    return [];
  }
  const carriers: Array<Record<string, string | number | boolean>> = [];
  for (const peer of Object.values(state.agents)) {
    if (peer.agentId === agent.agentId || peer.lifecycleState === "DESTROYED") {
      continue;
    }
    const cell = state.cells[peer.h3Index];
    if (!cell) {
      continue;
    }
    const dist = haversineKm(origin.lat, origin.lon, cell.lat, cell.lon);
    if (carries(antenna, cell)) {
      carriers.push({
        bearingDeg: Math.round(bearingDegrees(origin.lat, origin.lon, cell.lat, cell.lon)),
        signalDbm: receivedDbm(dist),
        offlineBeacon: peer.lifecycleState === "SEALED_STANDBY" || peer.uplinkLost,
        channelHint: peer.tunedChannels[0] ?? "public",
      });
    }
  }
  return carriers;
}
