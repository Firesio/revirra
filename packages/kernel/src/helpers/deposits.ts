/** A deposit gives its best first: the more of it is gone, the deeper and leaner is what remains. */

import { addMaterial, getMaterialQty, removeMaterial } from "./state-utils";
import type { CatalogueData, HexCell, MaterialId } from "../types/index";

/** Part of the deposit that is gone, 0..1. */
function workedShare(cell: HexCell, material: MaterialId): number {
  const gone = getMaterialQty(cell.dug ?? {}, material);
  return gone <= 0 ? 0 : gone / (gone + getMaterialQty(cell.resources, material));
}

/** How many times the time and charge of fresh ground the next kilogram takes. */
export function digEffort(cell: HexCell, material: MaterialId, { ground }: CatalogueData): number {
  return 1 + ground.depthEffort * workedShare(cell, material);
}

/** Takes up to `kg` out of the deposit and returns what came. */
export function takeFromDeposit(cell: HexCell, material: MaterialId, kg: number): number {
  const taken = removeMaterial(cell.resources, material, kg);
  cell.dug ??= {};
  addMaterial(cell.dug, material, taken);
  return taken;
}

/** What wells up again fills the deposit from below. */
export function refillDeposit(cell: HexCell, material: MaterialId, kg: number): void {
  addMaterial(cell.resources, material, kg);
  if (cell.dug) removeMaterial(cell.dug, material, kg);
}
