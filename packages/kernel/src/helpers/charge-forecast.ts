/** Who shares the current of a bus with a chassis that charges on it, and how long its battery takes with the rest. */

import { reserveRoomKwh } from "../channels/air-filter-channel";
import { producerKwIn } from "../channels/power-channels";
import type { AgentUnit, CatalogueData, H3Index, StructureInstance, WorldState } from "../types/index";
import { busOutputKw, heldOnBusKwh, missingChargeKwh, producersOnBus } from "./cell-bus";
import { computeChassisStats } from "./chassis-math";
import { carriedKwh } from "./electrolyte";
import { cellsOnBus } from "./power-grid";
import { clearSkinKwIn } from "./skin-power";

/** Nobody can say what a bus gives after that. */
export const FORECAST_H = 72;
/** Less than this is no current to speak of. */
export const TRICKLE_KW = 0.05;

const isChargingItself = ({ taskQueue: [head], lifecycleState }: AgentUnit): boolean =>
  lifecycleState === "ACTIVE" && head?.input.tool === "service" && head.input.action === "recharge" && head.input.targetId === "self" && head.startedAtEpochMin !== null;

/** The others that charge by order on this bus. */
function othersCharging(state: WorldState, unit: AgentUnit, cells: readonly H3Index[]): AgentUnit[] {
  return Object.values(state.agents).filter((other) => other.agentId !== unit.agentId && !other.transit && cells.includes(other.h3Index) && isChargingItself(other));
}

/** Filter towers whose capacitors are not full; half of what is left over goes to them. */
function fillingTowers(state: WorldState, cells: readonly H3Index[], catalogue: CatalogueData): { readonly tower: StructureInstance; readonly roomKwh: number }[] {
  return Object.values(state.structures).flatMap((tower) => {
    const spec = catalogue.designs[tower.template]?.channels.find((c) => c.type === "AirFilter");
    const roomKwh = spec?.type === "AirFilter" && tower.status === "OPERATIONAL" && cells.includes(tower.h3Index) ? reserveRoomKwh(tower, spec) : 0;
    return roomKwh > 0.01 ? [{ tower, roomKwh }] : [];
  });
}

/**
 * Hours until the battery is full: this hour with what the sources give now, later ones under a clear sky. Null when
 * it is not full by the end of the forecast.
 */
export function hoursToCharge(state: WorldState, unit: AgentUnit, catalogue: CatalogueData): number | null {
  const cells = cellsOnBus(state, unit.h3Index, catalogue);
  const sources = producersOnBus(state, unit.h3Index, catalogue);
  const takesKw = state.cells[unit.h3Index]?.busTakesKw ?? 0;
  const sharers = 1 + othersCharging(state, unit, cells).length;
  const { solarPeakW } = computeChassisStats(unit, catalogue);
  let roomKwh = fillingTowers(state, cells, catalogue).reduce((sum, t) => sum + t.roomKwh, 0);
  let missing = missingChargeKwh(unit, catalogue) - heldOnBusKwh(state, unit, catalogue) - carriedKwh(unit.inventory, catalogue);
  for (let hour = 0; hour < FORECAST_H; hour += 1) {
    const makes = sources.reduce((sum, s) => sum + (hour === 0 ? s.outputKw ?? 0 : producerKwIn(state, s, hour, catalogue)), 0);
    const left = Math.max(0, makes - takesKw);
    const toTowers = Math.min(roomKwh, left / 2);
    const gained = (left - toTowers) / sharers + clearSkinKwIn(state, unit, solarPeakW, hour) - catalogue.power.idleKw;
    if (gained >= missing) return hour + Math.max(0, missing) / Math.max(gained, 0.001);
    roomKwh -= toTowers;
    missing -= gained;
  }
  return null;
}

/** Where the current of this bus went when a chassis on it got none. */
export function describeCurrentTaken(state: WorldState, unit: AgentUnit, catalogue: CatalogueData): string {
  const makes = busOutputKw(state, unit.h3Index, catalogue) ?? 0;
  if (makes <= TRICKLE_KW) return "nothing here delivers power now";
  const cells = cellsOnBus(state, unit.h3Index, catalogue);
  const takes = state.cells[unit.h3Index]?.busTakesKw ?? 0;
  const takers = [
    ...(takes > 0 ? [`structures at work (${takes.toFixed(1)} kW)`] : []),
    ...fillingTowers(state, cells, catalogue).map(({ tower }) => `the capacitors of ${tower.template} ${tower.structureId}`),
    ...othersCharging(state, unit, cells).map(({ callsign }) => callsign),
  ];
  return `the ${makes.toFixed(1)} kW made here ${takers.length > 0 ? `went to ${takers.join(", ")}` : "went elsewhere"}`;
}
