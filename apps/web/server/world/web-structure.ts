/** Public view of one building somebody opened: its gauges, the ground it works on and the offers in it. */

import { CATALOGUE } from "@revirra/catalogue";
import type { ReadingView, StructureDetail } from "@revirra/contract";
import { formatAmount, openOffers, readStructure, reachesOf, type ReadingKind, type StructureInstance, type StructureReading } from "@revirra/kernel";
import type { ViewerContext } from "./viewer.ts";

/** What lies or is kept inside. Agents may read the public view too, so it is given to a tenth of what fits (O-10). */
const HELD: ReadonlySet<ReadingKind> = new Set<ReadingKind>(["charge_kwh", "reserve_kwh", "residue_kg", "stock_kg", "tank_kwh"]);

export function tenths(amount: number, most: number): number {
  return most > 0 ? Math.round((amount / most) * 10) / 10 : 0;
}

function projectReading({ kind, amount, most, material }: StructureReading): ReadingView {
  const shown = HELD.has(kind) && most !== undefined ? tenths(amount, most) * most : amount;
  return { kind, amount: Number(shown.toFixed(2)), ...(most === undefined ? {} : { most: Number(most.toFixed(2)) }), ...(material ? { material } : {}) };
}

/** Only what the locker calls out to anybody: a locked one, and an offer kept for one node, speak to few. */
function publicOffers(s: StructureInstance): StructureDetail["offers"] {
  const open = s.locked ? [] : openOffers(s).filter((o) => o.targetNodeId === undefined);
  return open.map((o) => ({ offerId: o.offerId, gives: formatAmount(o.offerItem, o.offerQty), wants: formatAmount(o.requestItem, o.requestQty), sellerNodeId: o.sellerNodeId }));
}

export function detailStructure(s: StructureInstance, { state, charted }: ViewerContext): StructureDetail {
  return {
    structureId: s.structureId,
    readings: readStructure(state, s, CATALOGUE).map(projectReading),
    reaches: reachesOf(state, s, CATALOGUE).map(({ kind, cells, radiusKm }) => ({
      kind, cells: cells.filter((h3) => charted.has(h3)), ...(radiusKm === undefined ? {} : { radiusKm: Number(radiusKm.toFixed(1)) }),
    })),
    offers: publicOffers(s),
  };
}
