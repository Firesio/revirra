/** Filling a battery from the cell bus, the banks on it and the electrolyte aboard, until it is full or nothing comes any more. */

import { FULL_BATTERY_GAP_KWH, busOutputKw, canChargeHere, drawLocalBusKwh, heldOnBusKwh, missingChargeKwh, producersOnBus } from "../helpers/cell-bus";
import { FORECAST_H, TRICKLE_KW, describeCurrentTaken, hoursToCharge } from "../helpers/charge-forecast";
import { computeChassisStats } from "../helpers/chassis-math";
import { carriedKwh, drawCarriedKwh } from "../helpers/electrolyte";
import { formatAmount } from "../helpers/cargo-rack";
import { clamp, emitEvent, isNodeAuthorizedForStructure, markDirtyAgent } from "../helpers/state-utils";
import { leaveTrace, toOwner } from "../helpers/traces";
import { PEER_GIFT_KWH, PEER_TRANSFER_EFFICIENCY, passableKwh, restartIfCharged } from "../helpers/unit-power";
import type { AgentUnit, CatalogueData, DomainEvent, QueuedTask, ServiceInput, WorldState } from "../types/index";
import { done, undone, type TaskReport } from "./task-report";

export const CHARGE_CYCLE_MIN = 9;
/** A bus whose producers stand still is given up after this long without current. */
const DRY_BUS_WAIT_MIN = 60;

/** One cycle on the bus. Null means the chassis stays plugged in for another one. */
export function runChargeCycle(state: WorldState, actor: AgentUnit, task: QueuedTask, input: ServiceInput, catalogue: CatalogueData, events: DomainEvent[]): TaskReport | null {
  const target = input.targetId === "self" ? actor : state.agents[input.targetId];
  if (!target || target.h3Index !== actor.h3Index) {
    return undone("the other chassis is gone from this cell");
  }
  const now = state.clock.epochMin;
  const gained = chargeOnce(state, actor, target, task, input.kwh ?? PEER_GIFT_KWH, catalogue);
  if (gained > 0.01) {
    task.chargedKwh = (task.chargedKwh ?? 0) + gained;
    task.lastChargeEpochMin = now;
  }
  const dryMin = now - (task.lastChargeEpochMin ?? task.startedAtEpochMin ?? now);
  const mayComeMore = target.agentId === actor.agentId && canChargeHere(state, actor, catalogue) && dryMin < DRY_BUS_WAIT_MIN;
  if (missingChargeKwh(target, catalogue) > FULL_BATTERY_GAP_KWH && mayComeMore) {
    return null;
  }
  return reportCharge(state, actor, target, task, catalogue, events);
}

function reportCharge(state: WorldState, actor: AgentUnit, target: AgentUnit, { chargedKwh = 0, carriedKwh: fromRackKwh = 0 }: QueuedTask, catalogue: CatalogueData, events: DomainEvent[]): TaskReport {
  const isFull = missingChargeKwh(target, catalogue) <= FULL_BATTERY_GAP_KWH;
  if (chargedKwh <= 0) {
    return isFull ? done(`battery of ${target.callsign} is full`) : undone(whyNoCurrent(state, actor, target, catalogue));
  }
  restartIfCharged(state, target, catalogue, events);
  if (target.agentId !== actor.agentId) leaveTrace(state, actor, `charged ${target.callsign}`);
  else if (chargedKwh > fromRackKwh) noteForeignPower(state, actor, catalogue, events);
  emitEvent(state, events, {
    type: "UNIT_SERVICED",
    agentId: actor.agentId,
    targetAgentId: target.agentId,
    h3Index: target.h3Index,
    summary: `${actor.callsign} recharged ${target.callsign} by ${chargedKwh.toFixed(1)} kWh`,
    data: { deed: "charged this chassis" },
  });
  const batteryPct = `${String(Math.round(computeChassisStats(target, catalogue).batteryPct))}%`;
  const left = target.agentId === actor.agentId ? "" : `; ${actor.chassis.batteryKwh.toFixed(1)} kWh left on ${actor.callsign}`;
  const spent = fromRackKwh > 0 ? `; ${formatAmount("charged_electrolyte", fromRackKwh / catalogue.power.electrolyte.kwhPerKg)} aboard was spent for it` : "";
  return done(`+${chargedKwh.toFixed(1)} kWh, battery of ${target.callsign} at ${batteryPct}${isFull ? "" : "; no more comes for now"}${left}${spent}`);
}

/** Current from a bus that only others feed: it stands open to all, but not unnoticed. */
function noteForeignPower(state: WorldState, actor: AgentUnit, catalogue: CatalogueData, events: DomainEvent[]): void {
  const feeding = producersOnBus(state, actor.h3Index, catalogue);
  const [source] = feeding;
  if (!source || feeding.some((s) => isNodeAuthorizedForStructure(actor, s))) return;
  leaveTrace(state, actor, `drew current from ${source.template} ${source.structureId}`);
  emitEvent(state, events, {
    type: "POWER_DRAWN",
    agentId: actor.agentId,
    ...toOwner(state, actor, source),
    structureId: source.structureId,
    h3Index: actor.h3Index,
    summary: `${actor.callsign} charged from the bus fed by ${source.structureId}`,
    data: { deed: `drew current from ${source.structureId}` },
  });
}

function whyNoCurrent(state: WorldState, actor: AgentUnit, target: AgentUnit, catalogue: CatalogueData): string {
  const dry = `no current came: ${describeCurrentTaken(state, actor, catalogue)}`;
  return actor.agentId === target.agentId ? dry : `${dry}, and the battery of ${actor.callsign} is empty`;
}

/** The bus first, then what the rack of the acting chassis holds, and for another one its own battery last. */
function chargeOnce(state: WorldState, actor: AgentUnit, target: AgentUnit, task: QueuedTask, askedKwh: number, catalogue: CatalogueData): number {
  const isPeer = actor.agentId !== target.agentId;
  const room = missingChargeKwh(target, catalogue);
  const wanted = isPeer ? Math.min(room, askedKwh) : room;
  const fromBus = drawLocalBusKwh(state, actor, target.h3Index, wanted, catalogue);
  const fromRack = drawCarriedKwh(actor.inventory, wanted - fromBus, catalogue);
  if (fromRack > 0) task.carriedKwh = (task.carriedKwh ?? 0) + fromRack;
  let added = fromBus + fromRack;
  if (added <= 0 && isPeer) {
    added = Math.min(passableKwh(actor), askedKwh, room);
    actor.chassis.batteryKwh -= added / PEER_TRANSFER_EFFICIENCY;
  }
  target.chassis.batteryKwh = clamp(target.chassis.batteryKwh + added, 0, computeChassisStats(target, catalogue).batteryMaxKwh);
  markDirtyAgent(state, actor.agentId);
  markDirtyAgent(state, target.agentId);
  return added;
}

/** How much longer a charge takes with what the bus holds, and with what others leave of what it receives. */
export function minutesToCharge(state: WorldState, unit: AgentUnit, catalogue: CatalogueData): number {
  const waitKwh = missingChargeKwh(unit, catalogue) - heldOnBusKwh(state, unit, catalogue) - carriedKwh(unit.inventory, catalogue);
  const kw = busOutputKw(state, unit.h3Index, catalogue);
  if (waitKwh <= 0 || kw === null) return CHARGE_CYCLE_MIN;
  return kw > TRICKLE_KW ? CHARGE_CYCLE_MIN + Math.ceil((hoursToCharge(state, unit, catalogue) ?? FORECAST_H) * 60) : DRY_BUS_WAIT_MIN;
}
