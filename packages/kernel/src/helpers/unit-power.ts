import type { AgentUnit, DomainEvent, WorldState } from "../types/index";
import { emitEvent, markDirtyAgent } from "./state-utils";

/** Charge at which a shut-down core can boot again. */
const RESTART_KWH = 0.5;

/** A chassis that ran flat boots by itself once anything (solar skin, shelter, peer) recharges it. */
export function restartIfCharged(state: WorldState, unit: AgentUnit, events: DomainEvent[]): void {
  if (unit.lifecycleState !== "SHUTDOWN" || unit.chassis.batteryKwh < RESTART_KWH) {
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
