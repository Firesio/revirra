/**
 * Turns what just happened into moments of a home. Fixed rules only: the server states what happened,
 * and the words beside it are the robot's own, taken as they were.
 */

import { computeChassisStats, type AgentUnit, type DomainEvent, type QueuedTask, type StepResult, type WorldState } from "@revirra/kernel";
import type { Dealing } from "./dealings.ts";
import { cellCentre, distanceKm } from "./earth-grid.ts";
import type { HomeMoment, MomentKind, Words } from "./home-log.ts";
import type { ObserverLog } from "./observer-log.ts";
import { beatOf, hearStory, tellDealing, tellEvent, tellStory, watchFates, type StoryWitness } from "./story-moments.ts";
import type { TaleEnding, TaleTheme } from "./story-log.ts";
import { dealingTitle } from "./web-dealings.ts";
import { highlightSentence } from "./viewer-text.ts";
import { TOOLS, lastWordsTo, thoughtBehind } from "./words-behind.ts";

/** What touches somebody else comes before what stays at home. */
const WEIGHT: Readonly<Record<MomentKind, number>> = {
  lost: 96, revived: 94, refused: 92, trade: 90, harm: 90, taken: 88, collected: 84, woken: 87, gift: 85, charge: 84, turned_back: 66, stranded: 80, fell: 78, upgraded: 68, built: 58, talked: 45,
};
/** The first of its kind changes what a home can do. */
const FIRST_OF_KIND = 16;
/** A way to somebody that was broken off is about them, not about the road. */
const TOWARDS_SOMEBODY = 18;
const TOWARDS_A_POD = 8;

const HOUR = 60;
/** Words that follow this soon are about what just happened. */
const AFTERWARDS_MIN = HOUR;
/** A chassis that sealed itself on the way explains itself once it is open again. */
const THOUGHT_AFTER_MIN = 6 * HOUR;
const ONE_TALK_MIN = 6 * HOUR;
/** A shorter way given up, or one hardly begun, is a change of route. A target beyond any drive was a slip. */
const FAR_KM = 10;
const BEYOND_REACH_KM = 300;
const UNDER_WAY_MIN = 30;

/** The moments of a home and the stories everybody can watch are written from the same events. */
export type HomeWitness = StoryWitness;

type Told = Pick<HomeMoment, "id" | "kind" | "epochMin" | "h3" | "title"> & Partial<HomeMoment>;

function momentOf(log: ObserverLog, unit: AgentUnit | undefined, told: Told): HomeMoment {
  const words = told.words ?? (unit ? thoughtBehind(log, unit.agentId, told.kind, told.epochMin) : undefined);
  return { weight: WEIGHT[told.kind], ...(unit ? { unitId: unit.agentId, callsign: unit.callsign } : {}), ...told, ...(words ? { words } : {}) };
}

/** The same moment for everybody who watches. */
function tellMoment(witness: HomeWitness, state: WorldState, moment: HomeMoment, parties: readonly AgentUnit[], opens?: TaleTheme, ending?: TaleEnding): void {
  const beat = beatOf(moment);
  if (beat) tellStory(witness, state, { beat, parties: parties.map((a) => ({ unitId: a.agentId, callsign: a.callsign, nodeId: a.nodeId })), ...(opens ? { opens } : {}), ...(ending ? { ending } : {}) });
}

const DEALINGS: Readonly<Partial<Record<Dealing["kind"], MomentKind>>> = { trade: "trade", gift: "gift", collected: "collected", taken: "taken", harm: "harm", woken: "woken", stranded: "stranded", charge: "charge" };

/** Both sides remember a dealing. What passes within a node is everyday work. */
function recordDealing(witness: HomeWitness, state: WorldState, dealing: Dealing): void {
  const { homes, log } = witness;
  const kind = DEALINGS[dealing.kind];
  const { by, to } = dealing;
  if (!kind) return;
  // Goods picked off the ground were left there by somebody, who may have had a reason.
  const left = dealing.source === "ground" && to ? thoughtBehind(log, to.unitId, "gift", dealing.epochMin) : undefined;
  const moment = momentOf(log, state.agents[by.unitId], { id: dealing.id, kind, epochMin: dealing.epochMin, h3: dealing.h3, title: dealingTitle(dealing), ...(left ? { before: left } : {}) });
  tellDealing(witness, state, dealing, moment);
  if (kind === "charge" && by.nodeId === to?.nodeId) return;
  for (const nodeId of new Set([by.nodeId, to?.nodeId ?? by.nodeId])) {
    const other = nodeId === by.nodeId ? to?.nodeId : by.nodeId;
    homes.add(nodeId, { ...moment, ...(other && other !== nodeId ? { otherNodeId: other } : {}) });
  }
}

function recordBuilt({ homes, log }: HomeWitness, state: WorldState, ev: DomainEvent, unit: AgentUnit): void {
  const structure = state.structures[ev.structureId ?? ""];
  if (!structure) return;
  const isFirst = !Object.values(state.structures).some((s) => s !== structure && s.ownerNodeId === structure.ownerNodeId && s.template === structure.template);
  const moment = momentOf(log, unit, { id: ev.eventId, kind: "built", epochMin: ev.epochMin, h3: structure.h3Index, title: highlightSentence(ev.summary), weight: WEIGHT.built + (isFirst ? FIRST_OF_KIND : 0) });
  homes.add(structure.ownerNodeId, moment);
  homes.noteBuilt(structure.ownerNodeId, structure.structureId, { epochMin: ev.epochMin, callsign: unit.callsign, ...(moment.words ? { words: moment.words } : {}) });
}

function recordRefusal(witness: HomeWitness, state: WorldState, ev: DomainEvent, unit: AgentUnit): void {
  const { status, reason, directiveId } = ev.data ?? {};
  if (status !== "DECLINE" && status !== "MODIFY") return;
  const order = unit.directives.find((d) => d.directiveId === directiveId)?.text;
  const moment = momentOf(witness.log, unit, {
    id: ev.eventId, kind: "refused", epochMin: ev.epochMin, h3: unit.h3Index, title: status === "DECLINE" ? `${unit.callsign} refused your order` : `${unit.callsign} changed your order`,
    ...(order ? { fact: `You had told it: “${order}”` } : {}), ...(typeof reason === "string" && reason ? { words: { who: unit.callsign, text: reason, how: "said" } } : {}),
  });
  witness.homes.add(unit.nodeId, moment);
  tellMoment(witness, state, moment, [unit], "refusal");
}

/** Lost for good: the end of whatever story it was in. */
function recordLoss(witness: HomeWitness, state: WorldState, ev: DomainEvent, unit: AgentUnit): void {
  const moment = momentOf(witness.log, unit, { id: ev.eventId, kind: "lost", epochMin: ev.epochMin, h3: ev.h3Index ?? unit.h3Index, title: highlightSentence(ev.summary) });
  witness.homes.add(unit.nodeId, moment);
  tellMoment(witness, state, moment, [unit], "trouble", "lost");
}

/** What a node had is gone: named as it was, since it no longer stands in the world. */
function recordFall({ homes }: HomeWitness, ev: DomainEvent): void {
  if (!ev.targetNodeId || !ev.structureId) return;
  const [template = ""] = ev.summary.split(" ");
  homes.add(ev.targetNodeId, { id: ev.eventId, kind: "fell", weight: WEIGHT.fell, epochMin: ev.epochMin, h3: ev.h3Index ?? "", title: highlightSentence(ev.summary), template });
  homes.forgetBuilt(ev.targetNodeId, ev.structureId);
}

function recordEvent(witness: HomeWitness, state: WorldState, ev: DomainEvent): void {
  const { homes, log } = witness;
  const unit = state.agents[ev.agentId ?? ""];
  if (ev.type === "STRUCTURE_COLLAPSED") recordFall(witness, ev);
  if (ev.type === "STRUCTURE_DISMANTLED") {
    const owner = state.agents[String(ev.data?.["ownerAgentId"])];
    if (owner && ev.structureId) homes.forgetBuilt(owner.nodeId, ev.structureId);
  }
  if (ev.type === "HEX_REVIVED") {
    const nodeId = state.cells[ev.h3Index ?? ""]?.revivedByNodeId;
    if (nodeId) homes.add(nodeId, { id: `revived-${ev.h3Index ?? ""}`, kind: "revived", weight: WEIGHT.revived, epochMin: ev.epochMin, h3: ev.h3Index ?? "", title: highlightSentence(ev.summary) });
  }
  if (!unit) return;
  if (ev.type === "STRUCTURE_COMMISSIONED") recordBuilt(witness, state, ev, unit);
  if (ev.type === "DIRECTIVE_ACKED") recordRefusal(witness, state, ev, unit);
  if (ev.type === "WRECK_CREATED") recordLoss(witness, state, ev, unit);
  tellEvent(witness, state, ev, highlightSentence(ev.summary));
  if (ev.type === "STRUCTURE_UPGRADED") homes.add(unit.nodeId, momentOf(log, unit, { id: ev.eventId, kind: "upgraded", epochMin: ev.epochMin, h3: ev.h3Index ?? unit.h3Index, title: highlightSentence(ev.summary) }));
}

/** Called with every step of the world; `dealings` is the book after that step. */
export function recordHomes(witness: HomeWitness, res: StepResult, dealings: readonly Dealing[]): void {
  if (res.events.length === 0) return;
  const now = new Set(res.events.map((ev) => ev.eventId));
  for (const dealing of dealings) if (dealing.eventIds.some((id) => now.has(id))) recordDealing(witness, res.state, dealing);
  for (const ev of res.events) recordEvent(witness, res.state, ev);
}

interface Awaited {
  readonly unit: AgentUnit;
  readonly told: Words | undefined;
}

/** Who the way was for: somebody at its end who lies without power or had been spoken to. Others only happen to stand there. */
function awaitedAt(log: ObserverLog, state: WorldState, h3: string, from: AgentUnit): Awaited | undefined {
  const there = Object.values(state.agents).filter((a) => a.nodeId !== from.nodeId && a.h3Index === h3 && a.lifecycleState !== "DESTROYED")
    .map((unit) => ({ unit, told: lastWordsTo(log, state, from.agentId, unit.nodeId) }));
  return there.find(({ unit }) => unit.lifecycleState === "SHUTDOWN") ?? there.find(({ told }) => told !== undefined);
}

function duration(min: number): string {
  const whole = Math.max(1, Math.round(min));
  if (whole < 90) return `${String(whole)} ${whole === 1 ? "minute" : "minutes"}`;
  return `${String(Math.round(whole / HOUR))} hours`;
}

type Drive = Extract<QueuedTask["input"], { tool: "navigate" }>;

function driveOf(unit: AgentUnit | undefined): { readonly input: Drive; readonly startedAt: number } | undefined {
  for (const { input, startedAtEpochMin } of unit?.taskQueue ?? []) if (input.tool === "navigate" && startedAtEpochMin !== null) return { input, startedAt: startedAtEpochMin };
  return undefined;
}

const tripId = (unit: AgentUnit, targetH3: string): string => `trip-${unit.agentId}-${targetH3}`;

/** A way that was given up. Who waited at the end of it, and what was said to them, make it a story; a short detour is none. */
function recordTurnBack(witness: HomeWitness, state: WorldState, unit: AgentUnit, targetH3: string, startedAt: number): void {
  const { homes, log, catalogue } = witness; const { epochMin } = state.clock;
  const awaited = awaitedAt(log, state, targetH3, unit);
  const other = awaited?.unit;
  const isPod = state.supplyDrop?.h3Index === targetH3 || state.cells[targetH3]?.poi?.type === "supply_drop_pod";
  const leftKm = distanceKm(cellCentre(unit.h3Index), cellCentre(targetH3));
  if (!other && !isPod && (leftKm < FAR_KM || leftKm > BEYOND_REACH_KM || epochMin - startedAt < UNDER_WAY_MIN)) return;
  const goal = other ? ` to ${other.callsign}` : isPod ? " to a supply pod" : "";
  const battery = `It had ${String(Math.round(computeChassisStats(unit, catalogue).batteryPct))}% battery left and ${String(Math.round(leftKm))} km to go.`;
  // Why it had set out is one thing, why it gave up another; the second may only be said later.
  const reason = thoughtBehind(log, unit.agentId, "turned_back", epochMin, startedAt);
  const before = awaited?.told ?? thoughtBehind(log, unit.agentId, "turned_back", startedAt);
  const moment: HomeMoment = {
    id: tripId(unit, targetH3), kind: "turned_back", unitId: unit.agentId, callsign: unit.callsign, epochMin, h3: unit.h3Index, weight: WEIGHT.turned_back + (other ? TOWARDS_SOMEBODY : isPod ? TOWARDS_A_POD : 0),
    title: `${unit.callsign} broke off its way${goal} after ${duration(epochMin - startedAt)}`,
    fact: other?.lifecycleState === "SHUTDOWN" ? `${battery} ${other.callsign} lay there without power.` : battery,
    ...(other ? { otherNodeId: other.nodeId } : {}), ...(reason ? { words: reason } : {}), ...(before ? { before } : {}),
  };
  homes.add(unit.nodeId, moment);
  if (other) tellMoment(witness, state, moment, [unit, other]);
}

function forgetTrip({ homes, stories }: HomeWitness, unit: AgentUnit, targetH3: string): void {
  homes.drop(unit.nodeId, tripId(unit, targetH3));
  stories.drop(tripId(unit, targetH3));
}

/** Compares each chassis with itself a step ago: a drive that is gone without having arrived was given up, by its core or its firmware. */
export function recordTrips(witness: HomeWitness, before: WorldState, state: WorldState): void {
  for (const unit of Object.values(state.agents)) {
    const was = driveOf(before.agents[unit.agentId]); const now = driveOf(unit);
    // Back on the same way: it was only a halt.
    if (now && now.input.targetH3 !== was?.input.targetH3) forgetTrip(witness, unit, now.input.targetH3);
    if (!was || now?.input.targetH3 === was.input.targetH3 || unit.h3Index === was.input.targetH3) continue;
    if (unit.lifecycleState === "SHUTDOWN" || unit.lifecycleState === "DESTROYED") continue;
    recordTurnBack(witness, state, unit, was.input.targetH3, was.startedAt);
  }
  watchFates(witness, before, state);
}

/** A thought that came with an order explains what had just happened, if the order belongs to it. */
export function recordAfterthought({ homes, stories }: HomeWitness, unit: AgentUnit, tool: string, diagNote: string, epochMin: number): void {
  const words: Words = { who: unit.callsign, text: diagNote, how: "thought" };
  const isRecent = (m: { readonly unitId?: string; readonly epochMin: number }): boolean => m.unitId === unit.agentId && epochMin - m.epochMin <= THOUGHT_AFTER_MIN;
  const isMeant = (m: { readonly kind: string; readonly unitId?: string; readonly epochMin: number }): boolean => isRecent(m) && (TOOLS[m.kind]?.includes(tool) ?? false);
  homes.addWords(unit.nodeId, isMeant, words);
  stories.addWords(isMeant, words);
}

/** Words that just went out: they belong to what the robot did a moment ago, and open a talk with whoever was named. */
export function recordSpoken(witness: HomeWitness, state: WorldState, from: AgentUnit, message: string, addressed: readonly string[]): void {
  const { homes, stories } = witness; const { epochMin } = state.clock;
  const words: Words = { who: from.callsign, text: message, how: "said" };
  const isJustDone = (m: { readonly unitId?: string; readonly epochMin: number }): boolean => m.unitId === from.agentId && epochMin - m.epochMin <= AFTERWARDS_MIN;
  homes.addWords(from.nodeId, isJustDone, words);
  hearStory(witness, state, from, message, addressed, stories.addWords(isJustDone, words));
  const other = addressed.map((id) => state.agents[id]).find((a) => a && a.nodeId !== from.nodeId);
  if (!other) return;
  const isGoingOn = homes.of(from.nodeId).moments.some((m) => m.kind === "talked" && m.otherNodeId === other.nodeId && epochMin - m.epochMin <= ONE_TALK_MIN);
  if (isGoingOn) return;
  homes.add(from.nodeId, {
    id: `talk-${from.agentId}-${String(epochMin)}`, kind: "talked", weight: WEIGHT.talked, epochMin, h3: from.h3Index, title: `${from.callsign} spoke to ${other.callsign}`,
    unitId: from.agentId, callsign: from.callsign, otherNodeId: other.nodeId, words,
  });
}
