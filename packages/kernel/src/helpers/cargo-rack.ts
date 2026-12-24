/** Loading limits: no way of getting goods aboard goes past what the rack can carry. */

import { computeChassisStats } from "./chassis-math";
import { addMaterial, getMaterialQty, markDirtyAgent, markDirtyCell } from "./state-utils";
import { ALL_MATERIALS, SEEDS } from "../types/index";
import type { AgentUnit, CatalogueData, MaterialId, MaterialRecord, StructureInstance, WorldState } from "../types/index";

/** Counted by the piece; everything else is weighed. */
const COUNTED: ReadonlySet<MaterialId> = new Set(["precision_parts", ...SEEDS]);
/** What a structure without a store of its own can hold for its process. */
export const HOPPER_KG = 500;

export function formatAmount(material: string, qty: number): string {
  const rounded = String(Math.round(qty * 10) / 10);
  return ALL_MATERIALS.some((m) => m === material && COUNTED.has(m)) ? `${rounded} ${material}` : `${rounded} kg ${material}`;
}

export function formatLoad(record: MaterialRecord): string {
  return ALL_MATERIALS.filter((m) => getMaterialQty(record, m) >= 0.05).map((m) => formatAmount(m, getMaterialQty(record, m))).join(", ");
}

/** How much more of this material the rack takes. */
export function rackRoom(agent: AgentUnit, catalogue: CatalogueData, material: MaterialId): number {
  const { cargoCapacityKg, cargoMassKg } = computeChassisStats(agent, catalogue);
  const room = Math.max(0, cargoCapacityKg - cargoMassKg) / catalogue.materials[material].densityKgPerUnit;
  return COUNTED.has(material) ? Math.floor(room + 0.0001) : room;
}

export function describeRack(agent: AgentUnit, catalogue: CatalogueData): string {
  return `rack ${String(Math.round(computeChassisStats(agent, catalogue).cargoPct))}% full`;
}

/** Room left in a structure, in kilograms. */
export function storeRoomKg(s: StructureInstance, catalogue: CatalogueData): number {
  const depot = catalogue.designs[s.template]?.channels.find((c) => c.type === "DepotStorage");
  const capacityKg = depot?.type === "DepotStorage" ? depot.capacityKg : HOPPER_KG;
  const held = ALL_MATERIALS.reduce((sum, m) => sum + getMaterialQty(s.storageInventory, m) * catalogue.materials[m].densityKgPerUnit, 0);
  return Math.max(0, capacityKg - held);
}

/** Loads what fits and sets the rest down on the ground; returns what stayed on the ground. */
export function loadOrSetDown(state: WorldState, agent: AgentUnit, catalogue: CatalogueData, goods: MaterialRecord): MaterialRecord {
  const cell = state.cells[agent.h3Index];
  const left: MaterialRecord = {};
  for (const material of ALL_MATERIALS) {
    const qty = getMaterialQty(goods, material);
    const loaded = Math.min(qty, rackRoom(agent, catalogue, material));
    addMaterial(agent.inventory, material, loaded);
    if (cell) addMaterial(cell.groundItems, material, qty - loaded);
    addMaterial(left, material, qty - loaded);
  }
  markDirtyAgent(state, agent.agentId);
  if (cell && Object.keys(left).length > 0) markDirtyCell(state, cell.h3Index);
  return left;
}

/** ` (left on the ground, the rack is full: 40 kg copper)`, or nothing. */
export function leftBehindNote(left: MaterialRecord): string {
  const load = formatLoad(left);
  return load ? ` (left on the ground, the rack is full: ${load})` : "";
}
