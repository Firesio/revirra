/**
 * Charge that can be carried. Every power structure has a tank; spent electrolyte in it takes up what the bus cannot
 * hold. From there on it is goods like any other: whoever has it can use it, hand it on, sell it or lose it.
 */

import type { CatalogueData, H3Index, MaterialRecord, StructureInstance, WorldState } from "../types/index";
import { addMaterial, getMaterialQty, markDirtyAgent, markDirtyCell, markDirtyStructure, removeMaterial } from "./state-utils";

export function hasTank(s: StructureInstance, catalogue: CatalogueData): boolean {
  return catalogue.designs[s.template]?.channels.some((c) => c.type === "PowerProducer" || c.type === "PowerStorage") ?? false;
}

/** The charge in some goods. */
export function carriedKwh(goods: MaterialRecord, { power }: CatalogueData): number {
  return getMaterialQty(goods, "charged_electrolyte") * power.electrolyte.kwhPerKg;
}

function turn(goods: MaterialRecord, from: "charged_electrolyte" | "spent_electrolyte", kg: number): number {
  const turned = removeMaterial(goods, from, kg);
  addMaterial(goods, from === "charged_electrolyte" ? "spent_electrolyte" : "charged_electrolyte", turned);
  return turned;
}

/** Takes charge out; the liquid stays, spent. Returns what came. */
export function drawCarriedKwh(goods: MaterialRecord, wantedKwh: number, { power }: CatalogueData): number {
  return wantedKwh <= 0 ? 0 : turn(goods, "charged_electrolyte", wantedKwh / power.electrolyte.kwhPerKg) * power.electrolyte.kwhPerKg;
}

/** Lays current that is left over into the tanks on these cells; returns what they could not take. */
export function fillTanks(state: WorldState, cells: readonly H3Index[], surplusKwh: number, dtHours: number, catalogue: CatalogueData): number {
  const { kwhPerKg, fillKw, fillShare } = catalogue.power.electrolyte;
  let left = surplusKwh;
  if (left <= 0) return left;
  for (const s of Object.values(state.structures)) {
    if (left <= 0) break;
    if (s.status !== "OPERATIONAL" || !cells.includes(s.h3Index) || getMaterialQty(s.storageInventory, "spent_electrolyte") <= 0 || !hasTank(s, catalogue)) continue;
    const kg = turn(s.storageInventory, "spent_electrolyte", (Math.min(fillKw * dtHours, left) * fillShare) / kwhPerKg);
    left -= (kg * kwhPerKg) / fillShare;
    markDirtyStructure(state, s.structureId);
  }
  return Math.max(0, left);
}

/** The last few grams go at once. */
const leakingKg = (kg: number, share: number): number => (kg < 0.01 ? kg : kg * share);

/** No tank and no rack keeps charge for ever. */
export function leakCarriedCharge(state: WorldState, hours: number, { power }: CatalogueData): void {
  const share = (power.electrolyte.leakPerDay * hours) / 24;
  const leaks = (goods: MaterialRecord): boolean => turn(goods, "charged_electrolyte", leakingKg(getMaterialQty(goods, "charged_electrolyte"), share)) > 0;
  for (const unit of Object.values(state.agents)) if (leaks(unit.inventory)) markDirtyAgent(state, unit.agentId);
  for (const s of Object.values(state.structures)) if (leaks(s.storageInventory)) markDirtyStructure(state, s.structureId);
  for (const cell of Object.values(state.cells)) if (leaks(cell.groundItems)) markDirtyCell(state, cell.h3Index);
}
