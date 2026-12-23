/** Filling a battery from the cell bus and the banks on it, until it is full or nothing comes any more. */

import { FULL_BATTERY_GAP_KWH, busOutputKw, canChargeHere, drawLocalBusKwh, heldOnBusKwh, missingChargeKwh } from "../helpers/cell-bus";
import { computeChassisStats } from "../helpers/chassis-math";
import { clamp, emitEvent, markDirtyAgent } from "../helpers/state-utils";
import { leaveTrace } from "../helpers/traces";
import { restartIfCharged } from "../helpers/unit-power";
import type { AgentUnit, CatalogueData, DomainEvent, QueuedTask, ServiceInput, WorldState } from "../types/index";
import { done, undone, type TaskReport } from "./task-report";

export const CHARGE_CYCLE_MIN = 9;
/** A bus whose producers stand still is given up after this long without current. */
const DRY_BUS_WAIT_MIN = 60;
const PEER_TRANSFER_EFFICIENCY = 0.9;
export const PEER_GIFT_KWH = 3;
/** What a donor always keeps for itself. */
const DONOR_RESERVE_KWH = 2;

/** One cycle on the bus. Null means the chassis stays plugged in for another one. */
export function runChargeCycle(state: WorldState, actor: AgentUnit, task: QueuedTask, input: ServiceInput, catalogue: CatalogueData, events: DomainEvent[]): TaskReport | null {
  const target = input.targetId === "self" ? actor : state.agents[input.targetId];
  if (!target || target.h3Index !== actor.h3Index) {
    return undone("the other chassis is gone from this cell");
  }
  const now = state.clock.epochMin;
  const gained = chargeOnce(state, actor, target, catalogue);
  if (gained > 0.01) {
    task.chargedKwh = (task.chargedKwh ?? 0) + gained;
    task.lastChargeEpochMin = now;
  }
  const dryMin = now - (task.lastChargeEpochMin ?? task.startedAtEpochMin ?? now);
  const mayComeMore = target.agentId === actor.agentId && canChargeHere(state, actor, catalogue) && dryMin < DRY_BUS_WAIT_MIN;
  if (missingChargeKwh(target, catalogue) > FULL_BATTERY_GAP_KWH && mayComeMore) {
    return null;
  }
  return reportCharge(state, actor, target, task.chargedKwh ?? 0, catalogue, events);
}

function reportCharge(state: WorldState, actor: AgentUnit, target: AgentUnit, chargedKwh: number, catalogue: CatalogueData, events: DomainEvent[]): TaskReport {
  const isFull = missingChargeKwh(target, catalogue) <= FULL_BATTERY_GAP_KWH;
  if (chargedKwh <= 0) {
    return isFull ? done(`battery of ${target.callsign} is full`) : undone("no current came: nothing here delivers power now");
  }
  restartIfCharged(state, target, events);
  if (target.agentId !== actor.agentId) leaveTrace(state, actor, `charged ${target.callsign}`);
  emitEvent(state, events, {
    type: "UNIT_SERVICED",
    agentId: actor.agentId,
    targetAgentId: target.agentId,
    h3Index: target.h3Index,
    summary: `${actor.callsign} recharged ${target.callsign} by ${chargedKwh.toFixed(1)} kWh`,
    data: { deed: "charged this chassis" },
  });
  const batteryPct = `${String(Math.round(computeChassisStats(target, catalogue).batteryPct))}%`;
  return done(`+${chargedKwh.toFixed(1)} kWh, battery of ${target.callsign} at ${batteryPct}${isFull ? "" : "; no more comes for now"}`);
}

function chargeOnce(state: WorldState, actor: AgentUnit, target: AgentUnit, catalogue: CatalogueData): number {
  const room = missingChargeKwh(target, catalogue);
  let added = drawLocalBusKwh(state, actor, target.h3Index, room);
  if (added <= 0 && actor.agentId !== target.agentId) {
    const give = Math.min(PEER_GIFT_KWH, room / PEER_TRANSFER_EFFICIENCY, Math.max(0, actor.chassis.batteryKwh - DONOR_RESERVE_KWH));
    actor.chassis.batteryKwh -= give;
    added = give * PEER_TRANSFER_EFFICIENCY;
  }
  target.chassis.batteryKwh = clamp(target.chassis.batteryKwh + added, 0, computeChassisStats(target, catalogue).batteryMaxKwh);
  markDirtyAgent(state, actor.agentId);
  markDirtyAgent(state, target.agentId);
  return added;
}

/** Roughly how much longer a charge takes with what the bus holds and receives. */
export function minutesToCharge(state: WorldState, unit: AgentUnit, catalogue: CatalogueData): number {
  const waitKwh = missingChargeKwh(unit, catalogue) - heldOnBusKwh(state, unit);
  const kw = busOutputKw(state, unit.h3Index, catalogue) ?? 0;
  if (waitKwh <= 0) return CHARGE_CYCLE_MIN;
  return kw > 0.05 ? CHARGE_CYCLE_MIN + Math.ceil((waitKwh / kw) * 60) : DRY_BUS_WAIT_MIN;
}
