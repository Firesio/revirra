/**
 * A node as its owner finds it on coming back. Fixed rules pick what is told; nothing here comments
 * on it. The owner's words stand beside what the robots did, and the robots speak for themselves.
 */

import { structureTemplateName, type HomeBuildingView, type HomeListenerView, type HomeMomentView, type HomeOpenView, type HomeToldView, type HomeView, type DeedView, type MomentView } from "@revirra/contract";
import { formatAmount, type AgentUnit, type StructureInstance, type WorldState } from "@revirra/kernel";
import * as z from "zod/mini";
import { DEFAULT_MISSION, holdsSlot } from "./chassis.ts";
import { cellCentre, distanceKm, isGroundCell } from "./earth-grid.ts";
import type { HomeLog, HomeMoment, Words } from "./home-log.ts";
import { publicText } from "./public-text.ts";
import { beatOf } from "./story-moments.ts";
import { epochLabel } from "./viewer-text.ts";
import { isLabel } from "./words-behind.ts";

const MAX_TOLD_MOMENTS = 3;
const MAX_OPEN = 2;
const MAX_ORDERS = 3;
/** Three times the same news is one piece of news: each repeat weighs less. */
const SAME_KIND = 14;
const SAME_ROBOT = 2;
/** A pod farther from home than this is somebody else's. */
const POD_REACH_KM = 60;

const wordsOf = (words: Words): Words => ({ ...words, text: publicText(words.text) });

const placeOf = (h3: string) => (isGroundCell(h3) ? cellCentre(h3) : { lat: 0, lon: 0 });

function projectMoment(m: HomeMoment): HomeMomentView {
  return {
    id: m.id, kind: m.kind, epochMin: m.epochMin, epochLabel: epochLabel(m.epochMin), title: publicText(m.title), ...placeOf(m.h3),
    ...(m.fact ? { fact: publicText(m.fact) } : {}), ...(m.unitId ? { unitId: m.unitId } : {}), ...(m.callsign ? { callsign: m.callsign } : {}),
    ...(m.words ? { words: wordsOf(m.words) } : {}), ...(m.before ? { before: wordsOf(m.before) } : {}),
  };
}

const MAX_PUBLIC_MOMENTS = 12;
/** Its first words to somebody are in the radio already. */
const IN_THE_RADIO = "talked";

/** What stood out about one robot, for anybody who follows it: the owner's `your order` is `an order` to them. Newest first. */
export function publicMoments({ moments }: HomeLog, unitId: string): MomentView[] {
  return moments.filter((m) => m.unitId === unitId && m.kind !== IN_THE_RADIO).map((m) => ({ ...m, ...beatOf(m), kind: m.kind })).sort((a, b) => b.epochMin - a.epochMin).slice(0, MAX_PUBLIC_MOMENTS).map(projectMoment);
}

/** What a robot went on to do after it had answered an order. */
export function deedsAfter({ answers }: HomeLog, directiveId: string): { readonly then?: DeedView[] } {
  const deeds = answers?.[directiveId];
  return deeds?.length ? { then: deeds.map((d) => ({ text: publicText(d.text), epochLabel: epochLabel(d.epochMin) })) } : {};
}

/** The weightiest first, each pick making others like it lighter. */
export function pickMoments(moments: readonly HomeMoment[]): HomeMoment[] {
  const picked: HomeMoment[] = [];
  const worth = (m: HomeMoment): number => m.weight - SAME_KIND * picked.filter((p) => p.kind === m.kind).length - SAME_ROBOT * picked.filter((p) => p.unitId === m.unitId).length;
  while (picked.length < MAX_TOLD_MOMENTS) {
    const left = moments.filter((m) => !picked.includes(m));
    const [first, ...others] = left;
    if (!first) break;
    picked.push(others.reduce((a, b) => (worth(b) > worth(a) ? b : a), first));
  }
  return picked;
}

function projectBuilding(s: StructureInstance, log: HomeLog, since: number): HomeBuildingView {
  const note = log.built[s.structureId];
  const isNew = s.status === "IN_PROGRESS" || (note !== undefined && note.epochMin > since);
  return {
    structureId: s.structureId, template: z.parse(structureTemplateName, s.template), status: s.status, isNew, ...cellCentre(s.h3Index),
    ...(note ? { builtBy: note.callsign, builtAt: epochLabel(note.epochMin) } : {}), ...(note?.words ? { words: wordsOf(note.words) } : {}),
  };
}

/** What stands, and what stood there when the owner left. */
function buildingsOf(state: WorldState, nodeId: string, log: HomeLog, since: number): HomeBuildingView[] {
  const standing = Object.values(state.structures).filter((s) => s.ownerNodeId === nodeId).map((s) => projectBuilding(s, log, since));
  const gone = log.moments.filter((m) => m.kind === "fell" && m.template && m.epochMin > since)
    .map((m): HomeBuildingView => ({ structureId: m.id, template: z.parse(structureTemplateName, m.template), status: "FAULTED", isNew: false, isGone: true, ...placeOf(m.h3) }));
  return [...standing, ...gone];
}

function podNear(state: WorldState, crew: readonly AgentUnit[]): HomeOpenView[] {
  const drop = state.supplyDrop;
  if (!drop || crew.length === 0) return [];
  const at = cellCentre(drop.h3Index);
  const km = Math.min(...crew.map((a) => distanceKm(cellCentre(a.h3Index), at)));
  if (km > POD_REACH_KM) return [];
  return [{ id: "supply-pod", kind: "supply_pod", title: "A supply pod is coming down", detail: `${String(Math.round(km))} km from your nearest robot, free to whoever gets there first.`, dueMin: drop.landsAtEpochMin, ...at }];
}

function unsettledAt(s: StructureInstance): HomeOpenView[] {
  const base = { id: s.structureId, ...cellCentre(s.h3Index) };
  if (s.status === "FAULTED") return [{ ...base, kind: "broken", title: `The ${s.template} is broken`, detail: "It stands still until somebody repairs it." }];
  if (s.status === "IN_PROGRESS") return [{ ...base, kind: "building", title: `The ${s.template} is not finished`, detail: `${String(Math.round((s.buildProgressMin / Math.max(1, s.buildTotalMin)) * 100))}% of the work is done.` }];
  return (s.escrowOffers ?? []).slice(0, 1).map((o): HomeOpenView => ({ ...base, id: o.offerId, kind: "offer", title: `An offer waits in the ${s.template}`, detail: `${formatAmount(o.offerItem, o.offerQty)} for ${formatAmount(o.requestItem, o.requestQty)}. Nobody has taken it yet.` }));
}

const URGENCY: readonly HomeOpenView["kind"][] = ["no_power", "supply_pod", "broken", "building", "offer"];

function openMatters(state: WorldState, nodeId: string, crew: readonly AgentUnit[]): HomeOpenView[] {
  const dark = crew.filter((a) => a.lifecycleState === "SHUTDOWN").map((a): HomeOpenView => ({ id: a.agentId, kind: "no_power", title: `${a.callsign} lies without power`, detail: "It moves again once somebody charges it.", ...cellCentre(a.h3Index) }));
  const works = Object.values(state.structures).filter((s) => s.ownerNodeId === nodeId).flatMap(unsettledAt);
  return [...dark, ...podNear(state, crew), ...works].sort((a, b) => URGENCY.indexOf(a.kind) - URGENCY.indexOf(b.kind)).slice(0, MAX_OPEN);
}

/** The weightiest thing one of its own said or thought. What strangers said about it stays in the story. */
function headlineOf(state: WorldState, nodeId: string, picked: readonly HomeMoment[]): Pick<HomeView, "headline"> {
  const own = new Set(Object.values(state.agents).filter((a) => a.nodeId === nodeId).map((a) => a.callsign));
  const lines = picked.flatMap((m) => [m.words, m.before].flatMap((said) => (said && own.has(said.who) ? [{ said, epochMin: m.epochMin }] : [])));
  const best = lines.find((l) => !isLabel(l.said.text)) ?? lines[0];
  if (best) return { headline: { ...wordsOf(best.said), epochLabel: epochLabel(best.epochMin) } };
  return {};
}

interface Order {
  readonly text: string;
  readonly sentAt: number;
  readonly listener: HomeListenerView;
}

function ordersOf(unit: AgentUnit, epochMin: number, log: HomeLog): Order[] {
  return unit.directives.map((d) => ({
    text: publicText(d.text), sentAt: d.sentAtEpochMin,
    listener: { callsign: unit.callsign, status: d.acknowledged?.status ?? (d.arrivesAtEpochMin > epochMin ? "ON_ITS_WAY" : "PENDING"), ...(d.acknowledged?.reason ? { reason: publicText(d.acknowledged.reason) } : {}), ...deedsAfter(log, d.directiveId) },
  }));
}

/** The newest orders with what became of them, the same words told once; then the mission each robot came down with. */
function toldTo(state: WorldState, crew: readonly AgentUnit[], log: HomeLog): HomeToldView[] {
  const orders = crew.flatMap((a) => ordersOf(a, state.clock.epochMin, log)).sort((a, b) => b.sentAt - a.sentAt);
  const texts = [...new Set(orders.map((o) => o.text))].slice(0, MAX_ORDERS);
  const missions = crew.flatMap((a) => a.orders.priorities.filter((p) => p !== DEFAULT_MISSION).map((text, i): HomeToldView => ({ id: `${a.agentId}-mission-${String(i)}`, text: publicText(text), to: [{ callsign: a.callsign }] })));
  return [...texts.map((text, i): HomeToldView => ({ id: `order-${String(i)}`, text, to: orders.filter((o) => o.text === text).map((o) => o.listener) })), ...missions];
}

/** `since` is the world minute of the last visit; without it everything that is remembered counts as new. */
export function projectHome(state: WorldState, nodeId: string, log: HomeLog, since: number | undefined): HomeView {
  const crew = Object.values(state.agents).filter((a) => a.nodeId === nodeId && holdsSlot(state, a));
  const from = since ?? -1;
  const news = log.moments.filter((m) => m.epochMin > from);
  const picked = pickMoments(news);
  return {
    epochMin: state.clock.epochMin, ...(since === undefined ? {} : { sinceMin: since }),
    moments: [...picked].sort((a, b) => a.epochMin - b.epochMin).map(projectMoment), moreMoments: news.length - picked.length,
    ...headlineOf(state, nodeId, picked),
    buildings: buildingsOf(state, nodeId, log, from), open: openMatters(state, nodeId, crew.filter((a) => a.lifecycleState !== "DESTROYED")), told: toldTo(state, crew, log),
  };
}
