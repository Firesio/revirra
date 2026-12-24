/** The radio as conversations: who spoke with whom, together with what changed hands between them. */

import { spokenWords } from "./speech.js";
import type { DealView, TickerItem, UnitView } from "./types.js";

/** World minutes of silence after which the same two start a new conversation. */
const PAUSE_MIN = 180;

type TalkKind = "between" | "open" | "within";

interface Entry {
  readonly id: string;
  readonly epochMin: number;
  readonly epochLabel: string;
}

export interface SpokenLine extends Entry {
  readonly kind: "line";
  readonly unitId: string;
  readonly speaker: string;
  /** Call signs of those it was said to; empty when it was said to everybody who could hear. */
  readonly to: readonly string[];
  readonly text: string;
  readonly isWarning: boolean;
}

export interface DealLine extends Entry {
  readonly kind: "deal";
  readonly deal: DealView;
}

export interface Talk {
  readonly id: string;
  readonly kind: TalkKind;
  /** Nodes that take part, whoever began first. */
  readonly nodeIds: readonly string[];
  readonly isPrivate: boolean;
  /** Oldest first. */
  readonly entries: readonly (SpokenLine | DealLine)[];
  readonly lastMin: number;
}

interface Placed {
  readonly kind: TalkKind;
  readonly nodeIds: readonly string[];
  readonly isPrivate: boolean;
  readonly entry: SpokenLine | DealLine;
}

type Units = ReadonlyMap<string, UnitView>;

/** Its owner stays known by its unit id after the chassis is lost, when nobody else can say it. */
function nodeOf(units: Units, unitId: string): string {
  return units.get(unitId)?.nodeId ?? unitId;
}

function placeLine(item: TickerItem, units: Units, now: number): Placed {
  const cut = item.text.indexOf(": ");
  const speaker = units.get(item.unitId)?.callsign ?? (cut > 0 ? item.text.slice(0, cut) : "Unknown");
  const own = nodeOf(units, item.unitId); const to = item.to ?? [];
  const outsiders = [...new Set(to.map((id) => nodeOf(units, id)))].filter((id) => id !== own);
  const isWithin = item.audience === "node" || (to.length > 0 && outsiders.length === 0);
  const kind: TalkKind = isWithin ? "within" : outsiders.length > 0 ? "between" : "open";
  const names = to.flatMap((id) => units.get(id)?.callsign ?? []);
  const entry: SpokenLine = {
    kind: "line", id: item.id, epochMin: item.epochMin ?? now, epochLabel: item.epochLabel, unitId: item.unitId, speaker, to: names,
    text: spokenWords(cut > 0 ? item.text.slice(cut + 2) : item.text, speaker), isWarning: item.severity === "warn",
  };
  return { kind, nodeIds: kind === "between" ? [own, ...outsiders] : [own], isPrivate: item.audience === "private", entry };
}

function placeDeal(deal: DealView, units: Units): Placed {
  const own = nodeOf(units, deal.byUnitId); const other = nodeOf(units, deal.toUnitId);
  const entry: DealLine = { kind: "deal", id: deal.id, epochMin: deal.epochMin, epochLabel: deal.epochLabel, deal };
  return { kind: deal.isInternal ? "within" : "between", nodeIds: deal.isInternal ? [own] : [own, other], isPrivate: false, entry };
}

const keyOf = ({ kind, nodeIds }: Placed): string => `${kind}:${[...nodeIds].sort().join("+")}`;

const RANK: Readonly<Record<TalkKind, number>> = { between: 0, open: 1, within: 2 };

/** What passes between nodes first, then what was said to everybody, then what each keeps to itself; the latest on top of each. */
export function talksOf(ticker: readonly TickerItem[], deals: readonly DealView[], everybody: readonly UnitView[], now: number): Talk[] {
  const units: Units = new Map(everybody.map((u) => [u.unitId, u]));
  // The radio comes newest first; within one moment that order has to be turned as well.
  const placed = [...[...ticker].reverse().map((item) => placeLine(item, units, now)), ...deals.map((deal) => placeDeal(deal, units))].sort((a, b) => a.entry.epochMin - b.entry.epochMin);
  const talks: Talk[] = []; const running = new Map<string, number>();
  for (const one of placed) {
    const key = keyOf(one); const at = running.get(key); const talk = at === undefined ? undefined : talks[at];
    if (at !== undefined && talk && one.entry.epochMin - talk.lastMin <= PAUSE_MIN) {
      talks[at] = { ...talk, isPrivate: talk.isPrivate && one.isPrivate, entries: [...talk.entries, one.entry], lastMin: one.entry.epochMin };
      continue;
    }
    running.set(key, talks.length);
    talks.push({ id: `${key}:${one.entry.id}`, kind: one.kind, nodeIds: one.nodeIds, isPrivate: one.isPrivate, entries: [one.entry], lastMin: one.entry.epochMin });
  }
  return talks.sort((a, b) => RANK[a.kind] - RANK[b.kind] || b.lastMin - a.lastMin);
}

/** `9 kg copper`, or what there is to say when nobody weighed it. */
function goodsOf(deal: DealView): string {
  return deal.goods ?? (deal.kind === "charge" ? "power" : "goods");
}

const VERB: Readonly<Record<string, string>> = { trade: "gave", gift: "gave", shared: "handed", charge: "charged", taken: "took", collected: "picked up" };

/** Who did what to whom, in the words of a card: `CORVANE-H gave 9 kg copper`. */
export function dealWords(deal: DealView): { readonly gave: string; readonly got: string } {
  if (deal.kind === "collected") return { gave: `${deal.by} picked up ${goodsOf(deal)}`, got: `left there by ${deal.to}, who had called it over the radio` };
  if (deal.kind === "taken") return { gave: `${deal.by} took ${goodsOf(deal)}`, got: `from ${deal.to}` };
  if (deal.kind === "trade") return { gave: `${deal.by} gave ${goodsOf(deal)}`, got: `${deal.to} gave ${deal.returned ?? "something back"}` };
  return { gave: `${deal.by} ${VERB[deal.kind] ?? "gave"} ${deal.kind === "charge" ? `${deal.to} with ${goodsOf(deal)}` : goodsOf(deal)}`, got: deal.kind === "charge" ? "" : `to ${deal.to}` };
}
