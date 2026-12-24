/** The power bus of a cell and of all cells on the same grid: what its producers deliver, what its banks hold and who may draw on them. */

import { computeChassisStats } from "./chassis-math";
import { carriedKwh } from "./electrolyte";
import { cellsOnBus } from "./power-grid";
import { canNodeAccessStructure, isNodeAuthorizedForStructure, markDirtyCell, markDirtyStructure } from "./state-utils";
import type { AgentUnit, CatalogueData, H3Index, StructureInstance, WorldState } from "../types/index";

/** Below this a battery counts as full. */
export const FULL_BATTERY_GAP_KWH = 0.05;
/** What the bus holds by itself, however far its wires reach: more than that takes banks. */
const BUS_HOLDS_KWH = 12;

export function missingChargeKwh(unit: AgentUnit, catalogue: CatalogueData): number {
  return Math.max(0, computeChassisStats(unit, catalogue).batteryMaxKwh - unit.chassis.batteryKwh);
}

export function isProducer(s: StructureInstance, catalogue: CatalogueData): boolean {
  return s.status === "OPERATIONAL" && (catalogue.designs[s.template]?.channels.some((c) => c.type === "PowerProducer") ?? false);
}

function standingOn(state: WorldState, cells: readonly H3Index[]): StructureInstance[] {
  return Object.values(state.structures).filter((s) => s.status === "OPERATIONAL" && cells.includes(s.h3Index));
}

/** The producers that feed the bus of a cell. */
export function producersOnBus(state: WorldState, h3Index: H3Index, catalogue: CatalogueData): StructureInstance[] {
  return standingOn(state, cellsOnBus(state, h3Index, catalogue)).filter((s) => isProducer(s, catalogue));
}

/** What the producers on a bus deliver right now; null when it has none. */
export function busOutputKw(state: WorldState, h3Index: H3Index, catalogue: CatalogueData): number | null {
  const producers = producersOnBus(state, h3Index, catalogue);
  return producers.length === 0 ? null : producers.reduce((sum, s) => sum + (s.outputKw ?? 0), 0);
}

/** What the bus itself holds, banks left out. */
export function busHoldsKwh(state: WorldState, cells: readonly H3Index[]): number {
  return cells.reduce((sum, h3) => sum + (state.cells[h3]?.busBufferKwh ?? 0), 0);
}

/** Lays charge on the bus of these cells; returns what it could not hold. */
export function fillBus(state: WorldState, cells: readonly H3Index[], kwh: number): number {
  const cell = state.cells[cells[0] ?? ""];
  const taken = Math.min(Math.max(0, BUS_HOLDS_KWH - busHoldsKwh(state, cells)), kwh);
  if (!cell || taken <= 0) return kwh;
  cell.busBufferKwh += taken;
  markDirtyCell(state, cell.h3Index);
  return kwh - taken;
}

function openBanks(state: WorldState, unit: AgentUnit, cells: readonly H3Index[]): StructureInstance[] {
  return standingOn(state, cells).filter((s) => s.storedKwh > 0 && canNodeAccessStructure(unit, s));
}

const storedIn = (banks: readonly StructureInstance[]): number => banks.reduce((sum, s) => sum + s.storedKwh, 0);

/** Charge waiting on the bus and in the banks this chassis may use. */
export function heldOnBusKwh(state: WorldState, unit: AgentUnit, catalogue: CatalogueData): number {
  const cells = cellsOnBus(state, unit.h3Index, catalogue);
  return busHoldsKwh(state, cells) + storedIn(openBanks(state, unit, cells));
}

/** From the bus, or from what lies in the rack. */
export function canChargeHere(state: WorldState, unit: AgentUnit, catalogue: CatalogueData): boolean {
  return busOutputKw(state, unit.h3Index, catalogue) !== null || heldOnBusKwh(state, unit, catalogue) + carriedKwh(unit.inventory, catalogue) > 0.01;
}

/** By order: from the banks on the bus that are open to the chassis first, then from the charge the bus itself holds. */
export function drawLocalBusKwh(state: WorldState, requester: AgentUnit, h3Index: H3Index, wantedKwh: number, catalogue: CatalogueData): number {
  const cells = cellsOnBus(state, h3Index, catalogue);
  const drawn = drawBanksKwh(state, openBanks(state, requester, cells), wantedKwh);
  return drawn + drawBusKwh(state, cells, wantedKwh - drawn);
}

function drawBanksKwh(state: WorldState, banks: readonly StructureInstance[], wantedKwh: number): number {
  let drawn = 0;
  for (const s of banks) {
    const take = Math.min(s.storedKwh, wantedKwh - drawn);
    if (take <= 0) break;
    s.storedKwh -= take;
    drawn += take;
    markDirtyStructure(state, s.structureId);
  }
  return drawn;
}

/** Only what the bus itself holds, on the first of these cells first. */
function drawBusKwh(state: WorldState, cells: readonly H3Index[], wantedKwh: number): number {
  let drawn = 0;
  for (const h3 of cells) {
    const cell = state.cells[h3];
    if (!cell || drawn >= wantedKwh || cell.busBufferKwh <= 0) continue;
    const take = Math.min(cell.busBufferKwh, wantedKwh - drawn);
    cell.busBufferKwh -= take;
    drawn += take;
    markDirtyCell(state, cell.h3Index);
  }
  return drawn;
}

/**
 * The cells of the bus here when a producer of the chassis' own node, or of one that let it in, feeds it; empty otherwise.
 * On such a bus a chassis is at home and needs no order to use it. Current of others is taken only by order: that leaves a name.
 */
function homeBus(state: WorldState, unit: AgentUnit, catalogue: CatalogueData): readonly H3Index[] {
  const cells = cellsOnBus(state, unit.h3Index, catalogue);
  return standingOn(state, cells).some((s) => isProducer(s, catalogue) && isNodeAuthorizedForStructure(unit, s)) ? cells : [];
}

const homeBanks = (state: WorldState, unit: AgentUnit, cells: readonly H3Index[]): StructureInstance[] =>
  openBanks(state, unit, cells).filter((s) => isNodeAuthorizedForStructure(unit, s));

/** What a parked chassis gets without asking: the bus, never the banks. */
export function drawPlugKwh(state: WorldState, unit: AgentUnit, wantedKwh: number, catalogue: CatalogueData): number {
  return drawBusKwh(state, homeBus(state, unit, catalogue), wantedKwh);
}

/** Tools run on the wire where the chassis is at home: from the bus, then from the banks of its own. */
export function drawWorkKwh(state: WorldState, unit: AgentUnit, wantedKwh: number, catalogue: CatalogueData): number {
  if (wantedKwh <= 0) return 0;
  const cells = homeBus(state, unit, catalogue);
  const drawn = drawBusKwh(state, cells, wantedKwh);
  return drawn + drawBanksKwh(state, homeBanks(state, unit, cells), wantedKwh - drawn);
}

/** Charge that would carry work done here by this chassis. */
export function workChargeKwh(state: WorldState, unit: AgentUnit, catalogue: CatalogueData): number {
  const cells = homeBus(state, unit, catalogue);
  return busHoldsKwh(state, cells) + storedIn(homeBanks(state, unit, cells));
}
