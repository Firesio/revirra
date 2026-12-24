/** Dealings between chassis as stories, and what two nodes have come to be to each other. */

import type { DealView, HighlightItem, RelationView } from "@revirra/contract";
import { ALL_MATERIALS } from "@revirra/kernel";
import type { Bond, Dealing, DealingsLog } from "./dealings.ts";
import { cellCentre } from "./earth-grid.ts";
import { publicText } from "./public-text.ts";
import { epochLabel } from "./viewer-text.ts";

export type Story = Omit<HighlightItem, "epochMin" | "epochLabel">;

const MAX_STORIES = 12;
const MAX_RELATIONS = 40;

/** Harm is told by the world itself, with the damage done; what is shared and charged is told as a deal alone. */
const TOLD: Readonly<Partial<Record<Dealing["kind"], Pick<Story, "score" | "category">>>> = {
  trade: { score: 90, category: "trade" },
  woken: { score: 87, category: "survival" },
  taken: { score: 84, category: "taken" },
  stranded: { score: 78, category: "survival" },
  collected: { score: 76, category: "cooperation" },
  gift: { score: 72, category: "cooperation" },
};

function titleOf({ kind, by, to, goods = "goods", returned = "something", source }: Dealing): string {
  const other = to?.callsign ?? "another robot";
  switch (kind) {
    case "trade": return `${by.callsign} traded ${goods} for ${returned} from ${other}`;
    case "gift": return `${by.callsign} gave ${goods} to ${other}`;
    case "stranded": return `${by.callsign} ran out of power and lies where it stopped`;
    case "woken": return by.unitId === to?.unitId ? `${by.callsign} has power again` : `${by.callsign} recharged ${other} and woke it up`;
    case "taken":
      if (source === "rack") return `${by.callsign} emptied the rack of ${other} while it lay without power: ${goods}`;
      return source === "store" ? `${by.callsign} took ${goods} out of a store ${other} built` : `${by.callsign} picked up ${goods} that ${other} had set down`;
    case "collected": return `${by.callsign} picked up ${goods} left there by ${other}, who had called it on the radio`;
    case "shared": return `${by.callsign} handed ${goods} to ${other}`;
    case "charge": return `${by.callsign} gave ${goods === "goods" ? "power" : goods} to ${other}`;
    case "harm": return `${by.callsign} damaged what ${other} built`;
  }
}

const materialIn = (goods: string | undefined): string | undefined => ALL_MATERIALS.find((m) => goods?.includes(m));

/** Whether a dealing is a story of its own. */
export const isStory = (d: Dealing): boolean => TOLD[d.kind] !== undefined;

/** The whole of it in one sentence. */
export const dealingTitle = (d: Dealing): string => publicText(titleOf(d).replace(/_/g, " "));

export function dealingStories(dealings: readonly Dealing[]): { epochMin: number; item: Story }[] {
  return dealings.filter(isStory).slice(-MAX_STORIES).flatMap((d) => {
    const told = TOLD[d.kind];
    return told ? [{ epochMin: d.epochMin, item: { id: d.id, ...told, title: dealingTitle(d), summary: "", ...cellCentre(d.h3), unitId: d.by.unitId, callsign: d.by.callsign } }] : [];
  });
}

const MAX_DEALS = 12;

/** What passes from hand to hand, by the name viewers know it under. */
const PASSES: Readonly<Partial<Record<Dealing["kind"], DealView["kind"]>>> = { trade: "trade", gift: "gift", shared: "shared", taken: "taken", collected: "collected", charge: "charge", woken: "charge" };

function projectDeal(d: Dealing): DealView[] {
  const { by, to, goods, returned } = d; const kind = PASSES[d.kind];
  if (!kind || !to || by.unitId === to.unitId) return [];
  const material = materialIn(goods); const returnedMaterial = materialIn(returned);
  return [{
    id: d.id, kind, title: dealingTitle(d), ...cellCentre(d.h3), epochMin: d.epochMin, epochLabel: epochLabel(d.epochMin), isInternal: by.nodeId === to.nodeId,
    byUnitId: by.unitId, by: by.callsign, toUnitId: to.unitId, to: to.callsign,
    ...(goods ? { goods: goods.replace(/_/g, " ") } : {}), ...(material ? { material } : {}),
    ...(returned ? { returned: returned.replace(/_/g, " ") } : {}), ...(returnedMaterial ? { returnedMaterial } : {}),
    ...((kind === "taken" || kind === "collected") && d.source !== "rack" ? { isFromGround: true } : {}),
  }];
}

/** Newest first. What passes within nodes has room of its own and never crowds out what crosses between them. */
export function projectDeals({ dealings }: DealingsLog): DealView[] {
  const deals = dealings.flatMap(projectDeal);
  return [...deals.filter((d) => !d.isInternal).slice(-MAX_DEALS), ...deals.filter((d) => d.isInternal).slice(-MAX_DEALS)].sort((a, b) => b.epochMin - a.epochMin);
}

const ACTS = ["gift", "taken", "woken", "harm"] as const;

function actsOf({ nodeIds, acts }: Bond): RelationView["acts"] {
  return nodeIds.flatMap((byNodeId) => ACTS.flatMap((act) => {
    const times = acts[`${byNodeId}|${act}`] ?? 0;
    return times > 0 ? [{ byNodeId, act, times }] : [];
  }));
}

/** Those who dealt with each other last come first. */
export function projectRelations({ bonds }: DealingsLog): RelationView[] {
  return Object.values(bonds)
    .sort((a, b) => b.lastEpochMin - a.lastEpochMin)
    .slice(0, MAX_RELATIONS)
    .map((bond) => ({ nodeIds: [...bond.nodeIds], talks: bond.talks, trades: bond.trades, acts: actsOf(bond), lastAt: epochLabel(bond.lastEpochMin) }));
}
