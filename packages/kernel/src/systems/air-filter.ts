/** Lays the fields of the filter towers over the ground, and keeps account of the acid they take out of the air. */

import { airLoadOn, residueRoomKg } from "../channels/air-filter-channel";
import { airFilterOf, filteredCells } from "../helpers/air-filter";
import { soilPhOf } from "../helpers/structure-report";
import { addMaterial, clamp, emitEvent, getMaterialQty, markDirtyCell, markDirtyStructure, removeMaterial } from "../helpers/state-utils";
import { crossedInterval } from "../helpers/world-interval";
import type { CatalogueData, DomainEvent, HexCell, MaterialRecord, StructureInstance, WorldState } from "../types/index";

const LEACH_INTERVAL_MIN = 60;
/** Its node hears once that a hopper fills up, while there is still time. */
const NEARLY_FULL = 0.8;

export function runAirFilterSystem(state: WorldState, stepMin: number, catalogue: CatalogueData, events: DomainEvent[]): void {
  for (const s of Object.values(state.structures)) washDown(state, s, stepMin / 60, catalogue, events);
  const fields = filteredCells(state, catalogue);
  for (const cell of Object.values(state.cells)) {
    const field = fields.get(cell.h3Index);
    if (field) cell.filter = field;
    else delete cell.filter;
  }
  if (!crossedInterval(state, stepMin, LEACH_INTERVAL_MIN)) return;
  for (const s of Object.values(state.structures)) tellRivals(state, s, events);
  for (const cell of Object.values(state.cells)) leach(state, cell, catalogue, events);
}

/** Ground right beside a working tower that the field of another node keeps instead: told once for each node, for as long as the tower runs. */
function tellRivals(state: WorldState, s: StructureInstance, events: DomainEvent[]): void {
  const at = state.cells[s.h3Index];
  if (!at || s.fieldStrength === undefined) return;
  if (s.fieldStrength <= 0) {
    delete s.outweighedBy;
    return;
  }
  const lost = new Map<string, string[]>();
  for (const h3 of [s.h3Index, ...at.neighbors]) {
    const filter = state.cells[h3]?.filter;
    const keeper = filter && state.structures[filter.structureId]?.ownerNodeId;
    if (keeper && keeper !== s.ownerNodeId) lost.set(keeper, [...(lost.get(keeper) ?? []), h3]);
  }
  for (const [nodeId, cells] of lost) {
    if (s.outweighedBy?.includes(nodeId)) continue;
    s.outweighedBy = [...(s.outweighedBy ?? []), nodeId];
    markDirtyStructure(state, s.structureId);
    emitEvent(state, events, {
      type: "FIELD_OUTWEIGHED",
      targetNodeId: s.ownerNodeId,
      structureId: s.structureId,
      h3Index: s.h3Index,
      summary: `Beside filter_tower ${s.structureId} the field of NODE:${nodeId} is now the stronger one over ${cells.map((h3) => `h3:${h3}`).join(", ")}: that ground is filtered by them`,
    });
  }
}

/** What the field takes out of the air runs down into the hopper of its tower. */
function washDown(state: WorldState, s: StructureInstance, dtHours: number, catalogue: CatalogueData, events: DomainEvent[]): void {
  const spec = airFilterOf(s, catalogue);
  const cell = state.cells[s.h3Index];
  if (!spec || !cell || s.status !== "OPERATIONAL") return;
  if (bind(s.storageInventory, cell.groundItems, dtHours, catalogue)) markDirtyCell(state, cell.h3Index);
  const strength = s.fieldStrength ?? 0;
  if (strength <= 0) return;
  const holdsKg = spec.holdsKg * s.tier;
  const before = getMaterialQty(s.storageInventory, "acid_residue");
  const kg = (spec.hazeKgPerHour + spec.residueKgPerHour * airLoadOn(state, s, cell, catalogue)) * strength * dtHours;
  addMaterial(s.storageInventory, "acid_residue", Math.min(kg, residueRoomKg(s, spec)));
  markDirtyStructure(state, s.structureId);
  const after = getMaterialQty(s.storageInventory, "acid_residue");
  if (before >= holdsKg * NEARLY_FULL || after < holdsKg * NEARLY_FULL) return;
  emitEvent(state, events, {
    type: "HOPPER_FILLING",
    targetNodeId: s.ownerNodeId,
    structureId: s.structureId,
    h3Index: s.h3Index,
    summary: `filter_tower ${s.structureId} at h3:${s.h3Index} holds ${after.toFixed(0)} of ${String(holdsKg)} kg acid_residue; full, its field goes down`,
  });
}

/** Lime and acid that lie together turn into filler; what they weighed it weighs. */
function bind(held: MaterialRecord, outTo: MaterialRecord, dtHours: number, { residue }: CatalogueData): boolean {
  const kg = Math.min(getMaterialQty(held, "acid_residue"), getMaterialQty(held, "neutralizer_chem") * residue.boundPerChemKg, residue.bindKgPerHour * dtHours);
  if (kg <= 0) return false;
  const acid = removeMaterial(held, "acid_residue", kg);
  addMaterial(outTo, "aggregate", acid + removeMaterial(held, "neutralizer_chem", kg / residue.boundPerChemKg));
  return true;
}

/** A heap in the open seeps into the soil, and rain carries on from there; lime beside it stops that. */
function leach(state: WorldState, cell: HexCell, catalogue: CatalogueData, events: DomainEvent[]): void {
  if (getMaterialQty(cell.groundItems, "acid_residue") <= 0) return;
  const { residue } = catalogue;
  bind(cell.groundItems, cell.groundItems, LEACH_INTERVAL_MIN / 60, catalogue);
  if (getMaterialQty(cell.groundItems, "neutralizer_chem") > 0) return markDirtyCell(state, cell.h3Index);
  const kg = removeMaterial(cell.groundItems, "acid_residue", (residue.leachKgPerHour * LEACH_INTERVAL_MIN) / 60);
  const before = cell.revivalMetrics.soilHealth;
  cell.revivalMetrics.soilHealth = clamp(before - kg * residue.soilPerKg, 0, 1);
  cell.tailingsLoad = clamp(cell.tailingsLoad + kg * residue.tailingsPerKg, 0, 1);
  markDirtyCell(state, cell.h3Index);
  tellSouring(state, cell, before, events);
}

const halfSteps = (soilHealth: number): number => Math.floor(soilPhOf(soilHealth) * 2);

/** Whoever filters or revived the ground reads it off the soil, half a pH at a time. */
function tellSouring(state: WorldState, cell: HexCell, before: number, events: DomainEvent[]): void {
  const soil = cell.revivalMetrics.soilHealth;
  const keeper = (cell.filter && state.structures[cell.filter.structureId]?.ownerNodeId) ?? cell.revivedByNodeId;
  if (!keeper || halfSteps(soil) === halfSteps(before)) return;
  emitEvent(state, events, {
    type: "SOIL_SOURED",
    targetNodeId: keeper,
    h3Index: cell.h3Index,
    summary: `acid_residue lying in the open at h3:${cell.h3Index} seeps into the ground: soil pH fell below ${((halfSteps(before)) / 2).toFixed(1)}, ${getMaterialQty(cell.groundItems, "acid_residue").toFixed(0)} kg still lie there`,
  });
}
