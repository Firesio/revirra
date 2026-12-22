/** The power bus of a cell: what its producers deliver, what its banks hold and who may draw on them. */

import { computeChassisStats } from "./chassis-math";
import { canNodeAccessStructure, markDirtyCell, markDirtyStructure } from "./state-utils";
import type { AgentUnit, CatalogueData, H3Index, StructureInstance, WorldState } from "../types/index";

/** Below this a battery counts as full. */
export const FULL_BATTERY_GAP_KWH = 0.05;

export function missingChargeKwh(unit: AgentUnit, catalogue: CatalogueData): number {
  return Math.max(0, computeChassisStats(unit, catalogue).batteryMaxKwh - unit.chassis.batteryKwh);
}

/** What the producers of a cell deliver right now; null when it has none. */
export function busOutputKw(state: WorldState, h3Index: H3Index, catalogue: CatalogueData): number | null {
  const isProducer = (s: StructureInstance): boolean => catalogue.designs[s.template]?.channels.some((c) => c.type === "PowerProducer") ?? false;
  const producers = Object.values(state.structures).filter((s) => s.h3Index === h3Index && s.status === "OPERATIONAL" && isProducer(s));
  return producers.length === 0 ? null : producers.reduce((sum, s) => sum + (s.outputKw ?? 0), 0);
}

function openBanks(state: WorldState, unit: AgentUnit, h3Index: H3Index): StructureInstance[] {
  return Object.values(state.structures).filter(
    (s) => s.h3Index === h3Index && s.status === "OPERATIONAL" && s.storedKwh > 0 && canNodeAccessStructure(unit, s),
  );
}

/** Charge waiting on the bus and in the banks this chassis may use. */
export function heldOnBusKwh(state: WorldState, unit: AgentUnit): number {
  return openBanks(state, unit, unit.h3Index).reduce((sum, s) => sum + s.storedKwh, state.cells[unit.h3Index]?.busBufferKwh ?? 0);
}

export function canChargeHere(state: WorldState, unit: AgentUnit, catalogue: CatalogueData): boolean {
  return busOutputKw(state, unit.h3Index, catalogue) !== null || heldOnBusKwh(state, unit) > 0.01;
}

/** Draws from the banks on the cell first, then from the charge held by the bus itself. */
export function drawLocalBusKwh(state: WorldState, requester: AgentUnit, h3Index: H3Index, wantedKwh: number): number {
  let drawn = 0;
  for (const s of openBanks(state, requester, h3Index)) {
    const take = Math.min(s.storedKwh, wantedKwh - drawn);
    if (take <= 0) {
      break;
    }
    s.storedKwh -= take;
    drawn += take;
    markDirtyStructure(state, s.structureId);
  }
  const cell = state.cells[h3Index];
  if (cell && drawn < wantedKwh && cell.busBufferKwh > 0) {
    const take = Math.min(cell.busBufferKwh, wantedKwh - drawn);
    cell.busBufferKwh -= take;
    drawn += take;
    markDirtyCell(state, cell.h3Index);
  }
  return drawn;
}
