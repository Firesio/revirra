import type { AgentUnit, CatalogueData, Class2ToolInput, DomainEvent, WorldState } from "../types/index";
import { emitEvent, markDirtyAgent } from "./state-utils";

export const PEER_TRANSFER_EFFICIENCY = 0.9;
/** What one transfer brings at most. */
export const PEER_GIFT_KWH = 2.7;

/** What another chassis could receive from this battery in one transfer. */
export const passableKwh = (donor: AgentUnit): number => Math.min(PEER_GIFT_KWH, donor.chassis.batteryKwh * PEER_TRANSFER_EFFICIENCY);

/** A chassis that ran flat boots once somebody or a shelter recharged it: its own skin feeds nothing while the core is down. */
export function restartIfCharged(state: WorldState, unit: AgentUnit, catalogue: CatalogueData, events: DomainEvent[]): void {
  if (unit.lifecycleState !== "SHUTDOWN" || unit.chassis.batteryKwh < catalogue.power.restartKwh) {
    return;
  }
  unit.lifecycleState = "ACTIVE";
  markDirtyAgent(state, unit.agentId);
  emitEvent(state, events, {
    type: "UNIT_RESTARTED",
    agentId: unit.agentId,
    h3Index: unit.h3Index,
    summary: `${unit.callsign} core restarted at ${unit.chassis.batteryKwh.toFixed(1)} kWh`,
  });
}

/** Work that leaves the cell, with nothing plugged in. */
export function movesOff(input: Class2ToolInput): boolean {
  return input.tool === "navigate" || (input.tool === "service" && input.action === "tow");
}

export function isUnderWay({ taskQueue: [head] }: AgentUnit): boolean {
  return head !== undefined && movesOff(head.input);
}

/** Ends a wait: the hatches open, unless the chassis sealed itself because its owner fell silent. */
export function endStandby(unit: AgentUnit): void {
  unit.standbyMode = "none";
  unit.standbyUntilEpochMin = null;
  if (unit.lifecycleState === "SEALED_STANDBY" && !unit.uplinkLost) {
    unit.lifecycleState = "ACTIVE";
  }
}

export function beginStandby(state: WorldState, unit: AgentUnit, mode: "normal" | "sealed", minutes: number): void {
  unit.standbyMode = mode;
  unit.standbyUntilEpochMin = state.clock.epochMin + minutes;
  if (mode === "sealed") {
    unit.lifecycleState = "SEALED_STANDBY";
  }
  markDirtyAgent(state, unit.agentId);
}
