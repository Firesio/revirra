import {
  allocateId,
  emitEvent,
  markDirtyAgent,
  sanitizeUntrustedText,
} from "../helpers/state-utils";
import { pushRfPacket } from "../helpers/unit-buffers";
import type {
  AgentUnit,
  CommandExecutionResult,
  DomainEvent,
  TransmitInput,
  WorldState,
} from "../types/index";
import { buildRfEventData, resolveSharedH3, sharedH3Field } from "./rf-share";

const URGENT_NODE_THROTTLE_MS = 180_000;
const ORBITAL_BEACON_COST_KWH = 0.15;
const ORBITAL_BEACON_COOLDOWN_MIN = 120;
const ORBITAL_BEACON_MAX_CHARS = 240;

export function handleNodeBackplaneTransmit(
  state: WorldState,
  agent: AgentUnit,
  input: TransmitInput,
  nowMs: number,
  events: DomainEvent[],
): CommandExecutionResult {
  const cleanMsg = sanitizeUntrustedText(input.message, 280);
  const sharedH3 = resolveSharedH3(state, input.shareH3);
  const canUrgent =
    agent.lastUrgentNodeMsgMs === undefined ||
    nowMs - agent.lastUrgentNodeMsgMs >= URGENT_NODE_THROTTLE_MS;
  const urgentWakes = input.urgent === true && canUrgent;
  if (urgentWakes) {
    agent.lastUrgentNodeMsgMs = nowMs;
  }
  const recipientIds = deliverNodePackets(state, agent, cleanMsg, urgentWakes, nowMs, sharedH3);
  markDirtyAgent(state, agent.agentId);
  emitEvent(state, events, {
    type: "RF_TRANSMITTED",
    agentId: agent.agentId,
    h3Index: agent.h3Index,
    summary: `${agent.callsign} NODE [node]${urgentWakes ? " URGENT" : ""}: ${cleanMsg}`,
    data: {
      ...buildRfEventData({ scope: "node", channel: "node", message: cleanMsg, recipientIds, sharedH3 }),
      urgent: urgentWakes,
    },
  });
  const recipients = recipientIds.length;
  return {
    tool: "transmit",
    ok: true,
    summary: `[RF_TX] node backplane delivered to ${recipients} of your chassis${urgentWakes ? ", as an alarm" : input.urgent === true ? "; no alarm, one was raised within the last 3 minutes of your core's time" : ""}`,
    data: { recipients, urgent: urgentWakes },
  };
}

function deliverNodePackets(
  state: WorldState,
  sender: AgentUnit,
  message: string,
  urgentWakes: boolean,
  nowMs: number,
  sharedH3: readonly string[],
): string[] {
  const ids: string[] = [];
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
      addressed: urgentWakes,
      piggybackOnly: !urgentWakes,
      urgent: urgentWakes,
      ...sharedH3Field(sharedH3),
    });
    ids.push(peer.agentId);
  }
  return ids;
}

export function handleOrbitalBeaconTransmit(
  state: WorldState,
  agent: AgentUnit,
  input: TransmitInput,
  nowMs: number,
  events: DomainEvent[],
): CommandExecutionResult {
  const gate = checkOrbitalBeaconGates(state, agent);
  if (gate) {
    return gate;
  }
  commitBeaconCost(state, agent);
  const cleanBody = sanitizeUntrustedText(input.message, ORBITAL_BEACON_MAX_CHARS);
  const formatted = `[CH-00 // NODE:${agent.nodeId} // ${agent.callsign}] ${cleanBody}`;
  const sharedH3 = resolveSharedH3(state, input.shareH3);
  const recipientIds = broadcastOrbitalBeacon(state, agent, formatted, nowMs, sharedH3);
  markDirtyAgent(state, agent.agentId);
  emitEvent(state, events, {
    type: "RF_TRANSMITTED",
    agentId: agent.agentId,
    h3Index: agent.h3Index,
    summary: formatted,
    data: buildRfEventData({ scope: "orbital_beacon", channel: "CH-00", message: formatted, recipientIds, sharedH3 }),
  });
  const recipients = recipientIds.length;
  return {
    tool: "transmit",
    ok: true,
    summary: "[RF_TX] CH-00 orbital beacon sent to every receiver on Earth",
    data: { recipients, channel: "CH-00" },
  };
}

function commitBeaconCost(state: WorldState, agent: AgentUnit): void {
  agent.chassis.batteryKwh = Math.max(0, agent.chassis.batteryKwh - ORBITAL_BEACON_COST_KWH);
  const cooldowns = state.nodeBeaconCooldownEpochMin ?? {};
  cooldowns[agent.nodeId] = state.clock.epochMin;
  state.nodeBeaconCooldownEpochMin = cooldowns;
  agent.lastBeaconEpochMin = state.clock.epochMin;
}

function checkOrbitalBeaconGates(
  state: WorldState,
  agent: AgentUnit,
): CommandExecutionResult | null {
  const last = state.nodeBeaconCooldownEpochMin?.[agent.nodeId];
  if (last !== undefined && state.clock.epochMin - last < ORBITAL_BEACON_COOLDOWN_MIN) {
    const remainingMin = ORBITAL_BEACON_COOLDOWN_MIN - (state.clock.epochMin - last);
    return {
      tool: "transmit",
      ok: false,
      fault: {
        code: "RF_COOLDOWN",
        message: `[RF_COOLDOWN] CH-00 orbital beacon cooling down — retry in ${remainingMin} min`,
        details: { remainingMin },
      },
    };
  }
  if (agent.chassis.batteryKwh < ORBITAL_BEACON_COST_KWH) {
    return {
      tool: "transmit",
      ok: false,
      fault: {
        code: "POWER_INSUFFICIENT",
        message: "[CMD_REJECTED] CH-00 orbital beacon requires 0.15 kWh reserve",
      },
    };
  }
  return null;
}

function broadcastOrbitalBeacon(
  state: WorldState,
  sender: AgentUnit,
  formattedMessage: string,
  nowMs: number,
  sharedH3: readonly string[],
): string[] {
  const ids: string[] = [];
  for (const peer of Object.values(state.agents)) {
    if (peer.agentId === sender.agentId || peer.lifecycleState === "DESTROYED") {
      continue;
    }
    pushRfPacket(state, peer, {
      packetId: allocateId(state, "rf"),
      fromAgentId: sender.agentId,
      fromCallsign: sender.callsign,
      scope: "orbital_beacon",
      channel: "CH-00",
      message: formattedMessage,
      epochMin: state.clock.epochMin,
      realTimeMs: nowMs,
      bearingDeg: 0,
      signalStrength: 1.0,
      addressed: true,
      ...sharedH3Field(sharedH3),
    });
    ids.push(peer.agentId);
  }
  return ids;
}
