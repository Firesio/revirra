import { computeChassisStats } from "../helpers/chassis-math";
import { bearingDegrees, haversineKm } from "../helpers/hex-math";
import {
  allocateId,
  emitEvent,
  hasActiveWeather,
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
  const rangeKm = computeEffectiveRfRangeKm(state, agent, vhfScope, stats.rfRangeKm, catalogue);
  const cleanMsg = sanitizeUntrustedText(input.message, 280);
  const sharedH3 = resolveSharedH3(state, input.shareH3);
  const deliveredTo = deliverRfToPeers(state, agent, {
    scope: vhfScope,
    channel,
    message: cleanMsg,
    rangeKm,
    nowMs,
    sharedH3,
  });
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
    summary: `[RF_TX] ${vhfScope}/${channel} radiated (${rangeKm.toFixed(1)} km horizon)`,
    data: { rangeKm: Number(rangeKm.toFixed(1)), recipients: deliveredTo.length },
  };
}

function computeEffectiveRfRangeKm(
  state: WorldState,
  agent: AgentUnit,
  scope: "local" | "regional",
  baseRangeKm: number,
  catalogue: CatalogueData,
): number {
  if (scope === "local") {
    return 1.6;
  }
  let range = baseRangeKm;
  for (const s of Object.values(state.structures)) {
    if (s.h3Index !== agent.h3Index || s.status !== "OPERATIONAL") {
      continue;
    }
    const design = catalogue.designs[s.template];
    if (!design) {
      continue;
    }
    for (const ch of design.channels) {
      if (ch.type === "RfRelay") {
        range = Math.max(range, ch.rangeKm);
      }
    }
  }
  if (hasActiveWeather(state, "acid_dust_front", state.cells[agent.h3Index])) {
    range *= 0.55;
  }
  if (isJammingActiveNear(state, agent.h3Index)) {
    range *= 0.35;
  }
  return range;
}

function isJammingActiveNear(state: WorldState, h3Index: string): boolean {
  const cell = state.cells[h3Index];
  if (!cell) {
    return false;
  }
  for (const unit of Object.values(state.agents)) {
    if (
      unit.jammingUntilEpochMin !== null &&
      unit.jammingUntilEpochMin > state.clock.epochMin
    ) {
      const jamCell = state.cells[unit.h3Index];
      if (jamCell) {
        const dist = haversineKm(cell.lat, cell.lon, jamCell.lat, jamCell.lon);
        if (dist <= unit.jammingRadiusKm) {
          return true;
        }
      }
    }
  }
  return false;
}

interface RfBroadcast {
  readonly scope: "local" | "regional";
  readonly channel: string;
  readonly message: string;
  readonly rangeKm: number;
  readonly nowMs: number;
  readonly sharedH3: readonly string[];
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
  distKm: number,
): RfPacket {
  const from = state.cells[sender.h3Index];
  const to = state.cells[peer.h3Index];
  const bearing = from && to ? bearingDegrees(to.lat, to.lon, from.lat, from.lon) : 0;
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
    signalStrength: Number(Math.max(0.1, 1 - distKm / Math.max(bc.rangeKm, 0.1)).toFixed(2)),
    addressed: isAddressedTo(peer, bc),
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
      !peerListensOn(peer, bc.channel)
    ) {
      continue;
    }
    const dist = haversineKm(origin.lat, origin.lon, peerCell.lat, peerCell.lon);
    const inLocalRing = bc.scope === "local" && (peer.h3Index === sender.h3Index || origin.neighbors.includes(peer.h3Index));
    if (!inLocalRing && dist > bc.rangeKm) {
      continue;
    }
    const packet = buildPacket(state, sender, peer, bc, dist);
    pushRfPacket(state, peer, packet);
    delivered.push(peer.agentId);
    replyOfflineCarrier(state, sender, peer, bc);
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
    const carriers = scanNearbyCarriers(state, agent, stats.rfRangeKm);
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
  rangeKm: number,
): Array<Record<string, string | number | boolean>> {
  const origin = state.cells[agent.h3Index];
  if (!origin) {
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
    if (dist <= rangeKm) {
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
