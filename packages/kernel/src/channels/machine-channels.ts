/** Machines that go on working while nobody is there, for as long as the bus carries them. */

import { digEffort, takeFromDeposit } from "../helpers/deposits";
import { addMaterial, emitEvent, getMaterialQty, markDirtyCell, markDirtyStructure } from "../helpers/state-utils";
import { ALL_MATERIALS } from "../types/index";
import type { AutoDiggerChannelSpec, CatalogueData, HexCell, MaterialId, MaterialRecord, StructureInstance, WorkshopChannelSpec } from "../types/index";
import { countHexMaterial, drawHexMaterial } from "./power-channels";
import { availableKw, type ChannelContext } from "./registry";

/** Dug where nobody chose: what builders want, not the rock around it. */
const SALVAGE: readonly MaterialId[] = ["scrap_steel", "copper", "silicon_waste"];
const LEAST_KG = 1;

/** What the digger is at: what it was told to dig, or else the richest salvage of the cell. */
export function digTarget(s: StructureInstance, cell: HexCell): MaterialId | undefined {
  const amount = (m: MaterialId): number => getMaterialQty(cell.resources, m);
  if (s.digs) return amount(s.digs) > 0 ? s.digs : undefined;
  return SALVAGE.filter((m) => amount(m) >= LEAST_KG).sort((a, b) => amount(b) - amount(a))[0];
}

/** The heap lies in the open: whoever comes first may load it. */
export function handleAutoDigger(spec: AutoDiggerChannelSpec, ctx: ChannelContext): void {
  const material = digTarget(ctx.structure, ctx.cell);
  if (!material || availableKw(ctx) < spec.powerKw) return;
  ctx.hexPool.demandKw += spec.powerKw;
  addMaterial(ctx.cell.groundItems, material, takeFromDeposit(ctx.cell, material, (spec.kgPerHour * ctx.dtHours) / digEffort(ctx.cell, material, ctx.catalogue)));
  markDirtyCell(ctx.state, ctx.cell.h3Index);
}

function weightKg(load: MaterialRecord, { materials }: CatalogueData): number {
  return ALL_MATERIALS.reduce((sum, m) => sum + getMaterialQty(load, m) * materials[m].densityKgPerUnit, 0);
}

/** One piece at a time; what does not end up in it is thrown out beside the shop. */
export function handleWorkshop(spec: WorkshopChannelSpec, ctx: ChannelContext): void {
  const { structure: s, state, cell, catalogue } = ctx;
  const needs = ALL_MATERIALS.filter((m) => getMaterialQty(spec.takes, m) > 0);
  if (needs.some((m) => countHexMaterial(ctx, m) < getMaterialQty(spec.takes, m)) || availableKw(ctx) < spec.powerKw) return;
  ctx.hexPool.demandKw += spec.powerKw;
  s.benchHours = Number(((s.benchHours ?? 0) + ctx.dtHours).toFixed(4));
  markDirtyStructure(state, s.structureId);
  if (s.benchHours < spec.hoursPerUnit) return;
  s.benchHours = 0;
  for (const m of needs) drawHexMaterial(ctx, m, getMaterialQty(spec.takes, m));
  addMaterial(s.storageInventory, spec.makes, 1);
  addMaterial(cell.groundItems, spec.offcuts, weightKg(spec.takes, catalogue) - catalogue.materials[spec.makes].densityKgPerUnit);
  markDirtyCell(state, cell.h3Index);
  emitEvent(state, ctx.events, {
    type: "PART_MADE",
    targetNodeId: s.ownerNodeId,
    structureId: s.structureId,
    h3Index: s.h3Index,
    summary: `${s.structureId} finished one ${spec.makes}; ${String(getMaterialQty(s.storageInventory, spec.makes))} lie in it at h3:${s.h3Index}`,
  });
}
