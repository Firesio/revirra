/**
 * Bounded per-unit buffers. Everything an agent has not read yet sits here, so without a limit
 * one talkative stranger could fill another unit's memory and the persisted sector.
 */

import type { AgentUnit, DomainEvent, RfPacket, WorldState } from "../types/index";
import { markDirtyAgent } from "./state-utils";

export const MAX_RF_INBOX = 24;
export const MAX_RF_PER_SENDER = 6;
export const MAX_PENDING_EVENTS = 24;

/** Results the acting agent already received as the reply to its own call. */
const ECHOED_TO_ACTOR = new Set([
  "COMMAND_REJECTED",
  "CONFIGURED",
  "DIRECTIVE_ACKED",
  "INSPECT_COMPLETED",
  "NVRAM_UPDATED",
  "RF_TRANSMITTED",
  "SURVEY_COMPLETED",
  "TASK_ABORTED",
  "TASK_ACCEPTED",
  "UNIT_MOVED",
]);

export function pushRfPacket(state: WorldState, unit: AgentUnit, packet: RfPacket): void {
  const inbox = unit.rfInboxBuffer;
  const fromSender = inbox.filter((p) => p.fromAgentId === packet.fromAgentId);
  if (fromSender.length >= MAX_RF_PER_SENDER) {
    dropPacket(unit, fromSender[0]);
  } else if (inbox.length >= MAX_RF_INBOX) {
    dropPacket(unit, inbox.find((p) => p.scope !== "node") ?? inbox[0]);
  }
  unit.rfInboxBuffer.push(packet);
  markDirtyAgent(state, unit.agentId);
}

function dropPacket(unit: AgentUnit, packet: RfPacket | undefined): void {
  unit.rfInboxBuffer = unit.rfInboxBuffer.filter((p) => p !== packet);
  unit.rfOverflowCount += 1;
}

/** Repeats of the same line replace the earlier one instead of piling up. */
export function pushUnitEvent(unit: AgentUnit, evt: DomainEvent): void {
  if (evt.agentId === unit.agentId && ECHOED_TO_ACTOR.has(evt.type)) {
    return;
  }
  const kept = unit.pendingEvents.filter((e) => e.summary !== evt.summary);
  kept.push(evt);
  const excess = kept.length - MAX_PENDING_EVENTS;
  if (excess > 0) {
    kept.splice(0, excess);
    unit.eventOverflowCount += excess;
  }
  unit.pendingEvents = kept;
}

/** Empties both buffers once their content has been delivered to the agent. */
export function drainUnitBuffers(unit: AgentUnit): void {
  unit.rfInboxBuffer = [];
  unit.pendingEvents = [];
  unit.rfOverflowCount = 0;
  unit.eventOverflowCount = 0;
}
