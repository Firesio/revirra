/**
 * What chassis did to and for each other, as spectators are told it. Kept beside the world, never
 * inside it: no agent reads this, and nothing in the world depends on it.
 */

import { formatAmount, type AgentUnit, type DomainEvent, type StepResult, type WorldState } from "@revirra/kernel";
import { isRecord, readNumber, readString, readStringArray } from "../util.ts";
import type { ObserverLog } from "./observer-log.ts";
import { lastWordsBetween } from "./words-behind.ts";

const MAX_DEALINGS = 80;
/** What a node does within itself is kept apart, so that it never pushes out what two nodes did. */
const MAX_INTERNAL = 24;
const MAX_BONDS = 400;
/** Goods handed back within this long are the other half of one trade. */
const TRADE_WINDOW_MIN = 6 * 60;

/**
 * `shared`: goods handed over within one node. `charge`: power given to another chassis, whoever owns it.
 * `collected`: goods off the ground that the one who left them there had spoken to the other about.
 */
const DEALING_KINDS = ["gift", "trade", "collected", "taken", "stranded", "woken", "harm", "shared", "charge"] as const;
type DealingKind = (typeof DEALING_KINDS)[number];
/** What one node did to another, counted by who did it. */
type BondAct = "gift" | "taken" | "woken" | "harm";

const GOODS_SOURCES = ["ground", "store", "rack"] as const;
type GoodsSource = (typeof GOODS_SOURCES)[number];

interface Party {
  readonly unitId: string;
  readonly callsign: string;
  readonly nodeId: string;
}

export interface Dealing {
  readonly id: string;
  readonly kind: DealingKind;
  readonly epochMin: number;
  readonly h3: string;
  /** Who acted: gave, took, helped or did harm. */
  readonly by: Party;
  readonly to?: Party;
  /** `9 kg copper`, already in words. */
  readonly goods?: string;
  /** What came back for it. */
  readonly returned?: string;
  /** Where goods were taken from. */
  readonly source?: GoodsSource;
  /** Ids of the world's own events this tells about. */
  readonly eventIds: readonly string[];
}

/** Everything two nodes ever had to do with each other. */
export interface Bond {
  readonly nodeIds: readonly [string, string];
  talks: number;
  trades: number;
  lastEpochMin: number;
  /** `<node>|<act>` to how often. */
  acts: Record<string, number>;
}

export interface DealingsLog {
  dealings: Dealing[];
  bonds: Record<string, Bond>;
}

const partyOf = (a: AgentUnit): Party => ({ unitId: a.agentId, callsign: a.callsign, nodeId: a.nodeId });

function bondOf(log: DealingsLog, a: string, b: string, epochMin: number): Bond | undefined {
  if (a === b) return undefined;
  const nodeIds: readonly [string, string] = a < b ? [a, b] : [b, a];
  const key = nodeIds.join("|");
  const bond = log.bonds[key] ?? { nodeIds, talks: 0, trades: 0, lastEpochMin: epochMin, acts: {} };
  bond.lastEpochMin = epochMin;
  log.bonds[key] = bond;
  const all = Object.entries(log.bonds);
  if (all.length > MAX_BONDS) {
    const [oldest] = all.reduce((x, y) => (y[1].lastEpochMin < x[1].lastEpochMin ? y : x));
    log.bonds = Object.fromEntries(all.filter(([k]) => k !== oldest));
  }
  return bond;
}

function countAct(log: DealingsLog, { by, to, epochMin }: Dealing, act: BondAct, change: 1 | -1): void {
  const bond = to ? bondOf(log, by.nodeId, to.nodeId, epochMin) : undefined;
  if (!bond) return;
  const key = `${by.nodeId}|${act}`;
  bond.acts[key] = Math.max(0, (bond.acts[key] ?? 0) + change);
}

/** Goods that came the other way not long ago, and were not answered yet. */
function findOpenGift(log: DealingsLog, gift: Dealing): Dealing | undefined {
  return log.dealings.findLast((d) => d.kind === "gift" && d.by.nodeId === gift.to?.nodeId && d.to?.nodeId === gift.by.nodeId && gift.epochMin - d.epochMin <= TRADE_WINDOW_MIN);
}

function addGift(log: DealingsLog, gift: Dealing): void {
  const first = findOpenGift(log, gift);
  if (!first) {
    log.dealings.push(gift);
    countAct(log, gift, "gift", 1);
    return;
  }
  countAct(log, first, "gift", -1);
  // The trade takes the place of the gift that opened it, so nobody is told the same thing twice.
  const trade: Dealing = { ...first, kind: "trade", epochMin: gift.epochMin, h3: gift.h3, eventIds: [...first.eventIds, ...gift.eventIds], ...(gift.goods ? { returned: gift.goods } : {}) };
  log.dealings = [...log.dealings.filter((d) => d !== first), trade];
  const bond = bondOf(log, gift.by.nodeId, first.by.nodeId, gift.epochMin);
  if (bond) bond.trades += 1;
}

const textOf = (ev: DomainEvent, key: string): string | undefined => {
  const value = ev.data?.[key];
  return typeof value === "string" ? value : undefined;
};

function amountOf(ev: DomainEvent, itemKey: string, qtyKey: string): string | undefined {
  const item = textOf(ev, itemKey);
  const qty = ev.data?.[qtyKey];
  return item && typeof qty === "number" ? formatAmount(item, qty) : undefined;
}

/** The chassis of another node that goods, a chassis or a structure belonged to. */
function wronged(state: WorldState, ev: DomainEvent): AgentUnit | undefined {
  const direct = state.agents[textOf(ev, "leftByAgentId") ?? textOf(ev, "ownerAgentId") ?? ev.targetAgentId ?? ""];
  if (direct) return direct;
  const structure = state.structures[ev.structureId ?? ""];
  const builder = structure ? state.agents[structure.ownerAgentId] : undefined;
  return builder ?? Object.values(state.agents).find((a) => a.nodeId === (structure?.ownerNodeId ?? ev.targetNodeId));
}

/** What the kernel calls it when one chassis charges another. */
const CHARGED = "charged this chassis";

const HARM = new Set(["STRUCTURE_SABOTAGED", "STRUCTURE_DISMANTLED"]);

function kindOf(ev: DomainEvent): "gift" | "trade" | "taken" | "harm" | undefined {
  if (ev.type === "CARGO_TRANSFERRED") return "gift";
  if (ev.type === "ESCROW_SETTLED") return "trade";
  if (ev.type === "UNIT_STRIPPED") return "taken";
  if (ev.type === "CARGO_MOVED") return textOf(ev, "op") === "pickup" || textOf(ev, "op") === "withdraw" ? "taken" : undefined;
  return HARM.has(ev.type) ? "harm" : undefined;
}

function sourceOf(ev: DomainEvent): GoodsSource {
  if (ev.type === "UNIT_STRIPPED") return "rack";
  return ev.structureId ? "store" : "ground";
}

const isInternal = ({ by, to }: Dealing): boolean => to !== undefined && by.unitId !== to.unitId && by.nodeId === to.nodeId;

/** Goods handed over within a node: shown to viewers, and no dealing between two nodes. */
function recordShared(log: DealingsLog, actor: AgentUnit, other: AgentUnit, ev: DomainEvent): void {
  const goods = amountOf(ev, "item", "qty");
  if (ev.type !== "CARGO_TRANSFERRED") return;
  log.dealings.push({ id: ev.eventId, kind: "shared", epochMin: ev.epochMin, h3: ev.h3Index ?? actor.h3Index, by: partyOf(actor), to: partyOf(other), eventIds: [ev.eventId], ...(goods ? { goods } : {}) });
}

/** Power passed from battery to battery. One that woke the other is told as that. */
function recordCharge(log: DealingsLog, { state, events }: StepResult, ev: DomainEvent): void {
  const giver = state.agents[ev.agentId ?? ""]; const other = state.agents[ev.targetAgentId ?? ""];
  if (ev.type !== "UNIT_SERVICED" || ev.data?.["deed"] !== CHARGED || !giver || !other || giver === other) return;
  if (events.some((e) => e.type === "UNIT_RESTARTED" && e.agentId === other.agentId)) return;
  const goods = /\d+(?:\.\d+)? kWh/.exec(ev.summary)?.[0];
  log.dealings.push({ id: ev.eventId, kind: "charge", epochMin: ev.epochMin, h3: ev.h3Index ?? giver.h3Index, by: partyOf(giver), to: partyOf(other), eventIds: [ev.eventId], ...(goods ? { goods } : {}) });
}

/** Whoever set the goods down had called the other by name since shortly before: nobody was robbed. */
function wasArranged(radio: ObserverLog, taken: Dealing): boolean {
  return taken.kind === "taken" && taken.source === "ground" && taken.to !== undefined && lastWordsBetween(radio, taken.to.unitId, taken.by.unitId, taken.epochMin) !== undefined;
}

/** What one chassis did to another. Only what crosses from node to node counts in their relations. */
function recordDealing(log: DealingsLog, state: WorldState, ev: DomainEvent, radio: ObserverLog): void {
  const kind = kindOf(ev);
  const actor = state.agents[ev.agentId ?? ""];
  if (!kind || !actor) return;
  const other = wronged(state, ev);
  if (!other) return;
  if (other.nodeId === actor.nodeId) { recordShared(log, actor, other, ev); return; }
  const base: Dealing = { id: ev.eventId, kind, epochMin: ev.epochMin, h3: ev.h3Index ?? actor.h3Index, by: partyOf(actor), to: partyOf(other), eventIds: [ev.eventId] };
  if (kind === "gift") {
    const goods = amountOf(ev, "item", "qty");
    addGift(log, { ...base, ...(goods ? { goods } : {}) });
  } else if (kind === "trade") {
    const goods = amountOf(ev, "paidItem", "paidQty"); const returned = amountOf(ev, "soldItem", "soldQty");
    log.dealings.push({ ...base, ...(goods ? { goods } : {}), ...(returned ? { returned } : {}) });
    const bond = bondOf(log, actor.nodeId, other.nodeId, ev.epochMin);
    if (bond) bond.trades += 1;
  } else {
    const goods = textOf(ev, "load");
    const dealing: Dealing = { ...base, ...(goods ? { goods, source: sourceOf(ev) } : {}) };
    const isArranged = wasArranged(radio, dealing);
    log.dealings.push(isArranged ? { ...dealing, kind: "collected" } : dealing);
    if (!isArranged) countAct(log, dealing, kind, 1);
  }
}

/** Power gone and power back: the two moments in which a chassis depends on others. */
function recordFate(log: DealingsLog, { state, events }: StepResult, ev: DomainEvent): void {
  const unit = state.agents[ev.agentId ?? ""];
  if (!unit || (ev.type !== "UNIT_SHUTDOWN" && ev.type !== "UNIT_RESTARTED")) return;
  const base = { id: ev.eventId, epochMin: ev.epochMin, h3: ev.h3Index ?? unit.h3Index, eventIds: [ev.eventId] };
  if (ev.type === "UNIT_SHUTDOWN") {
    log.dealings.push({ ...base, kind: "stranded", by: partyOf(unit) });
    return;
  }
  const charge = events.find((e) => e.type === "UNIT_SERVICED" && e.targetAgentId === unit.agentId && e.agentId !== unit.agentId);
  const helper = state.agents[charge?.agentId ?? ""];
  // Without a helper a shelter did it, and there is nobody to name.
  const woken: Dealing = { ...base, kind: "woken", by: partyOf(helper ?? unit), to: partyOf(unit) };
  log.dealings.push(woken);
  countAct(log, woken, "woken", 1);
}

export function recordDealings(log: DealingsLog, res: StepResult, radio: ObserverLog): void {
  for (const ev of res.events) {
    recordDealing(log, res.state, ev, radio);
    recordFate(log, res, ev);
    recordCharge(log, res, ev);
  }
  const internal = log.dealings.filter(isInternal).slice(-MAX_INTERNAL); const others = log.dealings.filter((d) => !isInternal(d)).slice(-MAX_DEALINGS);
  if (internal.length + others.length < log.dealings.length) log.dealings = log.dealings.filter((d) => internal.includes(d) || others.includes(d));
}

/** Words that reached another node by name. */
export function recordTalk(log: DealingsLog, state: WorldState, from: AgentUnit, addressed: readonly string[]): void {
  const nodes = new Set(addressed.flatMap((id) => state.agents[id]?.nodeId ?? []));
  for (const nodeId of nodes) {
    const bond = bondOf(log, from.nodeId, nodeId, state.clock.epochMin);
    if (bond) bond.talks += 1;
  }
}

function parseParty(raw: unknown): Party | undefined {
  if (!isRecord(raw)) return undefined;
  const unitId = readString(raw, "unitId"); const callsign = readString(raw, "callsign"); const nodeId = readString(raw, "nodeId");
  return unitId && callsign && nodeId ? { unitId, callsign, nodeId } : undefined;
}

function parseDealing(raw: unknown): Dealing[] {
  if (!isRecord(raw)) return [];
  const kind = DEALING_KINDS.find((k) => k === raw["kind"]); const by = parseParty(raw["by"]); const to = parseParty(raw["to"]);
  const goods = readString(raw, "goods"); const returned = readString(raw, "returned"); const source = GOODS_SOURCES.find((s) => s === raw["source"]);
  if (!kind || !by) return [];
  return [{
    id: readString(raw, "id") ?? "", kind, epochMin: readNumber(raw, "epochMin") ?? 0, h3: readString(raw, "h3") ?? "", by, eventIds: readStringArray(raw, "eventIds") ?? [],
    ...(to ? { to } : {}), ...(goods ? { goods } : {}), ...(returned ? { returned } : {}), ...(source ? { source } : {}),
  }];
}

function parseBond([key, raw]: [string, unknown]): [string, Bond][] {
  const [a, b] = key.split("|");
  if (!isRecord(raw) || !a || !b) return [];
  const acts = isRecord(raw["acts"]) ? Object.entries(raw["acts"]).flatMap(([k, n]) => (typeof n === "number" ? [[k, n] as const] : [])) : [];
  return [[key, { nodeIds: [a, b], talks: readNumber(raw, "talks") ?? 0, trades: readNumber(raw, "trades") ?? 0, lastEpochMin: readNumber(raw, "lastEpochMin") ?? 0, acts: Object.fromEntries(acts) }]];
}

/** Worlds saved before this was kept start with an empty book. */
export function parseDealings(raw: unknown): DealingsLog {
  const { dealings, bonds } = isRecord(raw) ? raw : {};
  return {
    dealings: Array.isArray(dealings) ? dealings.flatMap(parseDealing) : [],
    bonds: isRecord(bonds) ? Object.fromEntries(Object.entries(bonds).flatMap(parseBond)) : {},
  };
}
