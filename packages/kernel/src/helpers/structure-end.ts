/** What a structure weighs, and what is left of it when it ends. */

import { ALL_MATERIALS } from "../types/index";
import type { CatalogueData, DomainEvent, MaterialRecord, StructureInstance, WorldState } from "../types/index";
import { computeMaterialMassKg } from "./chassis-math";
import { dropPlatesToGround } from "./plate-store";
import { formatAmount } from "./cargo-rack";
import { addMaterial, emitEvent, markDirtyCell, mergeMaterialRecords } from "./state-utils";

export function structureKg(s: StructureInstance, catalogue: CatalogueData): number {
  return Math.max(1, computeMaterialMassKg(s.materialCostPaid, catalogue));
}

/** What others had left there for a trade lies open now, and each of them is told where. */
function spillEscrow(state: WorldState, s: StructureInstance, left: MaterialRecord, events: DomainEvent[]): void {
  for (const offer of s.escrowOffers ?? []) {
    addMaterial(left, offer.offerItem, offer.offerQty);
    emitEvent(state, events, {
      type: "ESCROW_SPILLED",
      targetNodeId: offer.sellerNodeId,
      structureId: s.structureId,
      h3Index: s.h3Index,
      summary: `${s.structureId} is gone; ${formatAmount(offer.offerItem, offer.offerQty)} of yours from its escrow locker lies open on the ground at h3:${s.h3Index}`,
    });
  }
}

/** Everything stored in it and part of its own steel end up on the ground, whoever or whatever brought it down. */
export function bringDown(state: WorldState, s: StructureInstance, catalogue: CatalogueData, events: DomainEvent[]): MaterialRecord {
  const cell = state.cells[s.h3Index];
  const left: MaterialRecord = {};
  for (const mat of ALL_MATERIALS) {
    addMaterial(left, mat, Math.floor((s.materialCostPaid[mat] ?? 0) * catalogue.wear.recoveredShare));
  }
  mergeMaterialRecords(left, s.storageInventory);
  spillEscrow(state, s, left, events);
  if (cell) {
    mergeMaterialRecords(cell.groundItems, left);
    markDirtyCell(state, cell.h3Index);
  }
  dropPlatesToGround(state, { kind: "structure", structureId: s.structureId }, s.h3Index);
  delete state.structures[s.structureId];
  return left;
}
