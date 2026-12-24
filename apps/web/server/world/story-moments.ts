/**
 * Joins what happens to one robot into a story while it happens. Fixed rules only: what opens a story,
 * what belongs to it and what ends it. The server states what was measured; the words are the robots' own.
 */

import { computeChassisStats, type AgentUnit, type CatalogueData, type DomainEvent, type WorldState } from "@revirra/kernel";
import type { Dealing } from "./dealings.ts";
import { cellCentre, distanceKm } from "./earth-grid.ts";
import type { HomeMoment, NodeHomes, Words } from "./home-log.ts";
import type { ObserverLog } from "./observer-log.ts";
import { beatKindOf, heroOf, isEpilogue, isRunning, type Beat, type StoryBook, type Tale, type TaleEnding, type TaleParty, type TaleTheme } from "./story-log.ts";
import { lastWordsBetween, thoughtBehind, type Heard } from "./words-behind.ts";

export interface StoryWitness {
  readonly stories: StoryBook;
  readonly homes: NodeHomes;
  readonly log: ObserverLog;
  readonly catalogue: CatalogueData;
}

/** Below these a robot is in trouble, and above those it is out of it again. */
const LOW_BATTERY_PCT = 10;
const LOW_HULL_PCT = 30;
const SAFE_BATTERY_PCT = 35;
/** With more than this in the battery a vault is no temptation. */
const TEMPTED_BELOW_PCT = 50;

const HOUR = 60;
const DAY_MIN = 24 * HOUR;
/** How far back a story looks for what led up to it. */
const PROLOGUE_WORDS_MIN = 12 * HOUR;
const PROLOGUE_DEEDS = 2;
const PROLOGUE_WEIGHT = 66;
/** Lines one robot may add before something happens again. */
const LINES_BETWEEN_DEEDS = 2;
/** What it does next counts as its answer only this soon. */
const GOES_ON_WITHIN_MIN = 12 * HOUR;

const WEIGHT = { trouble: 70, said: 42, went_on: 60, recovered: 76, vault_left: 89, vault_stripped: 91 } as const;

const partyOf = (a: AgentUnit): TaleParty => ({ unitId: a.agentId, callsign: a.callsign, nodeId: a.nodeId });
const pct = (n: number): string => `${String(Math.round(n))}%`;
const batteryPct = (unit: AgentUnit, catalogue: CatalogueData): number => computeChassisStats(unit, catalogue).batteryPct;

function spokenBeat(heard: Pick<Heard, "fromUnitId" | "fromCallsign" | "message" | "epochMin">, h3: string, listeners: readonly string[]): Beat {
  const title = listeners.length > 0 ? `${heard.fromCallsign} to ${listeners.join(" and ")}` : `${heard.fromCallsign} on the radio`;
  return {
    id: `said-${heard.fromUnitId}-${String(heard.epochMin)}`, kind: "said", weight: WEIGHT.said, epochMin: heard.epochMin, h3, title, unitId: heard.fromUnitId,
    words: { who: heard.fromCallsign, text: heard.message, how: "said" },
  };
}

/** What two robots last told each other by name, before anything happened between them. */
function wordsBefore({ log }: StoryWitness, state: WorldState, hero: TaleParty, others: readonly TaleParty[], epochMin: number): Beat[] {
  const names = new Map([hero, ...others].map((p) => [p.unitId, p.callsign]));
  const pairs = others.length > 0 ? others.map((o) => [o.unitId, hero.unitId] as const) : everybodyWhoCalled(log, hero.unitId).map((id) => [id, hero.unitId] as const);
  return pairs.slice(0, 2).flatMap(([a, b]) => [[a, b], [b, a]] as const).flatMap(([from, to]) => {
    const heard = lastWordsBetween(log, from, to, epochMin, PROLOGUE_WORDS_MIN);
    const listener = names.get(to) ?? state.agents[to]?.callsign;
    return heard ? [spokenBeat(heard, state.agents[from]?.h3Index ?? "", listener ? [listener] : [])] : [];
  });
}

function everybodyWhoCalled(log: ObserverLog, unitId: string): string[] {
  return [...new Set(log.transmissions.filter((t) => t.to?.includes(unitId)).map((t) => t.fromUnitId))].reverse();
}

/** The weightiest things that had happened to the hero on the day before. */
function deedsBefore({ homes }: StoryWitness, hero: TaleParty, beat: Beat): Beat[] {
  return homes.of(hero.nodeId).moments
    .filter((m) => m.unitId === hero.unitId && m.id !== beat.id && m.weight >= PROLOGUE_WEIGHT && m.epochMin <= beat.epochMin && beat.epochMin - m.epochMin <= DAY_MIN)
    .slice(-PROLOGUE_DEEDS)
    .flatMap((m) => beatOf(m) ?? []);
}

/** A moment of a home as everybody else is told it: an order is `an order` there, not `yours`. */
export function beatOf(m: HomeMoment): Beat | undefined {
  const kind = beatKindOf(m.kind);
  if (!kind) return undefined;
  const { id, weight, epochMin, h3, fact, unitId, words, before } = m;
  return {
    id, kind, weight, epochMin, h3, title: m.title.replace(/ your order$/, " an order"),
    ...(fact ? { fact: fact.replace(/^You had told it:/, "It had been told:") } : {}), ...(unitId ? { unitId } : {}), ...(words ? { words } : {}), ...(before ? { before } : {}),
  };
}

function begin(witness: StoryWitness, state: WorldState, theme: TaleTheme, beat: Beat, parties: readonly TaleParty[], ending?: TaleEnding): void {
  const [hero, ...others] = parties;
  if (!hero) return;
  const { epochMin } = beat;
  const led = [...deedsBefore(witness, hero, beat), ...wordsBefore(witness, state, hero, others, epochMin)].filter((b) => b.id !== beat.id && b.words?.text !== beat.words?.text);
  const beats = [...led.sort((a, b) => a.epochMin - b.epochMin), beat];
  const spoke = led.flatMap((b) => { const speaker = state.agents[b.unitId ?? ""]; return b.kind === "said" && speaker ? [partyOf(speaker)] : []; });
  const cast = [...new Map([...parties, ...spoke].map((p) => [p.unitId, p])).values()];
  witness.stories.open({ id: `${hero.unitId}-${String(Math.round(epochMin))}`, theme, cast, openedMin: beats[0]?.epochMin ?? epochMin, lastMin: epochMin, beats, ...(ending ? { ending } : {}) });
}

const TELLS_THE_END: ReadonlySet<string> = new Set(["stranded", "lost"]);

/** Whether a beat belongs to a story: the hero takes part, or it is what became of somebody in it. */
function belongs(tale: Tale, beat: Beat, parties: readonly TaleParty[], epochMin: number): boolean {
  const isIn = (p: TaleParty | undefined): boolean => p !== undefined && parties.some((q) => q.unitId === p.unitId);
  if (isRunning(tale, epochMin) && isIn(heroOf(tale))) return true;
  return TELLS_THE_END.has(beat.kind) && (isRunning(tale, epochMin) || isEpilogue(tale, epochMin)) && tale.cast.some(isIn);
}

export interface Told {
  readonly beat: Beat;
  /** The hero of a new story first. */
  readonly parties: readonly TaleParty[];
  /** Begins a story when none is going on that it belongs to. */
  readonly opens?: TaleTheme;
  readonly ending?: TaleEnding;
}

/** Puts something that just happened into every story it belongs to. */
export function tellStory(witness: StoryWitness, state: WorldState, { beat, parties, opens, ending }: Told): void {
  const { stories } = witness; const { epochMin } = state.clock;
  const [first] = parties;
  const found = stories.tales.filter((t) => belongs(t, beat, parties, epochMin));
  for (const tale of found) stories.add(tale.id, beat, parties, heroOf(tale)?.unitId === first?.unitId ? ending : undefined);
  const isTold = found.some((t) => parties.some((p) => p.unitId === heroOf(t)?.unitId));
  if (opens && !isTold) begin(witness, state, opens, beat, parties, ending);
}

const DEAL_THEME: Readonly<Partial<Record<Dealing["kind"], TaleTheme>>> = { trade: "deal", gift: "deal", collected: "deal", charge: "deal", woken: "trouble", stranded: "trouble", taken: "harm", harm: "harm" };

/** What was left to whoever gave its power away: a gift out of the last reserve is another gift. */
function giverFact({ kind, by, to }: Dealing, state: WorldState, catalogue: CatalogueData): string | undefined {
  const giver = state.agents[by.unitId];
  if ((kind !== "charge" && kind !== "woken") || !giver || by.unitId === to?.unitId) return undefined;
  return `${by.callsign} had ${pct(batteryPct(giver, catalogue))} battery left for itself.`;
}

export function tellDealing(witness: StoryWitness, state: WorldState, dealing: Dealing, moment: HomeMoment): void {
  const beat = beatOf(moment);
  if (!beat) return;
  const { by, to } = dealing;
  const isWithin = to !== undefined && by.unitId !== to.unitId && by.nodeId === to.nodeId;
  const fact = giverFact(dealing, state, witness.catalogue);
  // Whoever was woken is the hero of being woken, not whoever happened to come by.
  const parties = dealing.kind === "woken" && to && to.unitId !== by.unitId ? [to, by] : to && to.unitId !== by.unitId ? [by, to] : [by];
  const theme = DEAL_THEME[dealing.kind];
  tellStory(witness, state, { beat: { ...beat, ...(fact ? { fact } : {}) }, parties, ...(theme && !(isWithin && theme === "deal") ? { opens: theme } : {}) });
}

/** The nearest robot that could come, if there is one on the same land. */
export function nearestAble(state: WorldState, unit: AgentUnit): { readonly unit: AgentUnit; readonly km: number } | undefined {
  const at = cellCentre(unit.h3Index);
  const able = Object.values(state.agents)
    .filter((a) => a.agentId !== unit.agentId && !a.transit && a.lifecycleState !== "SHUTDOWN" && a.lifecycleState !== "DESTROYED")
    .map((a) => ({ unit: a, km: distanceKm(cellCentre(a.h3Index), at) }))
    .filter(({ km }) => km < 500);
  return able.length > 0 ? able.reduce((a, b) => (b.km < a.km ? b : a)) : undefined;
}

interface Trouble {
  readonly sign: "battery" | "hull";
  readonly title: string;
}

function troublesOf(unit: AgentUnit, catalogue: CatalogueData): Trouble[] {
  const battery = batteryPct(unit, catalogue); const { hullPct } = unit.chassis;
  return [
    ...(battery < LOW_BATTERY_PCT ? [{ sign: "battery", title: `${unit.callsign} was down to ${pct(battery)} battery` } as const] : []),
    ...(hullPct < LOW_HULL_PCT ? [{ sign: "hull", title: `${unit.callsign} was down to ${pct(hullPct)} of its hull` } as const] : []),
  ];
}

/** Told once in each story, however long it lasts. */
function watchTrouble(witness: StoryWitness, state: WorldState, unit: AgentUnit): void {
  const { log, catalogue, stories } = witness; const { epochMin } = state.clock;
  if (unit.lifecycleState === "SHUTDOWN") return;
  for (const { sign, title } of troublesOf(unit, catalogue)) {
    const prefix = `low-${sign}-${unit.agentId}-`;
    if (stories.runningOf(unit.agentId, epochMin)?.beats.some((b) => b.id.startsWith(prefix))) continue;
    const near = nearestAble(state, unit);
    const thought = log.thoughts.findLast((t) => t.unitId === unit.agentId && epochMin - t.epochMin <= 3 * HOUR);
    const beat: Beat = {
      id: `${prefix}${String(Math.round(epochMin))}`, kind: "trouble", weight: WEIGHT.trouble, epochMin, h3: unit.h3Index, title, unitId: unit.agentId,
      ...(near ? { fact: `The nearest robot that could come was ${near.unit.callsign}, ${near.km < 1 ? "right beside it" : `${String(Math.round(near.km))} km away`}.` } : {}),
      ...(thought ? { words: { who: thought.callsign, text: thought.diagNote, how: "thought" } } : {}),
    };
    tellStory(witness, state, { beat, parties: [partyOf(unit)], opens: "trouble" });
  }
}

/** Out of trouble: with help if somebody came since it began, else by itself. */
function watchRecovery({ stories, catalogue }: StoryWitness, epochMin: number, unit: AgentUnit): void {
  const tale = stories.runningOf(unit.agentId, epochMin);
  const began = tale?.beats.findLast((b) => b.kind === "trouble" || b.kind === "stranded");
  const battery = batteryPct(unit, catalogue);
  if (!tale || !began || battery < SAFE_BATTERY_PCT || unit.chassis.hullPct < LOW_HULL_PCT || unit.lifecycleState === "SHUTDOWN") return;
  const wasHelped = tale.beats.some((b) => (b.kind === "charge" || b.kind === "woken") && b.unitId !== unit.agentId && b.epochMin >= began.epochMin);
  const beat: Beat = { id: `recovered-${unit.agentId}-${String(Math.round(epochMin))}`, kind: "recovered", weight: WEIGHT.recovered, epochMin, h3: unit.h3Index, title: `${unit.callsign} was back at ${pct(battery)} battery`, unitId: unit.agentId };
  stories.add(tale.id, beat, [], wasHelped ? "saved" : "out");
}

const isDriving = ({ taskQueue: [head] }: AgentUnit): boolean => head?.input.tool === "navigate" && head.startedAtEpochMin !== null;

/** It stood beside a store of living seeds that would have given it power at once, and set off without touching it. */
function watchVault(witness: StoryWitness, state: WorldState, was: AgentUnit, unit: AgentUnit): void {
  const poi = state.cells[unit.h3Index]?.poi; const alive = poi?.bioSamplesRemaining ?? 0;
  if (poi?.type !== "bio_vault" || !poi.intactCryoCore || alive === 0 || was.h3Index !== unit.h3Index || isDriving(was) || !isDriving(unit)) return;
  const battery = batteryPct(unit, witness.catalogue); const { epochMin } = state.clock;
  if (battery >= TEMPTED_BELOW_PCT) return;
  const words = thoughtBehind(witness.log, unit.agentId, "vault_left", epochMin);
  tellStory(witness, state, {
    parties: [partyOf(unit)], opens: "vault",
    beat: {
      id: `vault-${unit.agentId}-${unit.h3Index}`, kind: "vault_left", weight: WEIGHT.vault_left, epochMin, h3: unit.h3Index, unitId: unit.agentId,
      title: `${unit.callsign} drove on from a vault and left its living seeds untouched`,
      fact: `It had ${pct(battery)} battery. Breaking the vault open would have given it 4.5 kWh at once and killed ${alive === 1 ? "the last seed capsule" : `all ${String(alive)} seed capsules`} inside.`,
      ...(words ? { words } : {}),
    },
  });
}

/** Compares each robot with itself a step ago: trouble, the way out of it, and what it chose not to do. */
export function watchFates(witness: StoryWitness, before: WorldState, state: WorldState): void {
  for (const unit of Object.values(state.agents)) {
    const was = before.agents[unit.agentId];
    if (!was || unit.transit || unit.lifecycleState === "DESTROYED") continue;
    watchTrouble(witness, state, unit);
    watchVault(witness, state, was, unit);
    watchRecovery(witness, state.clock.epochMin, unit);
  }
}

/** What only a story remembers: a vault broken open. */
export function tellEvent(witness: StoryWitness, state: WorldState, ev: DomainEvent, title: string): void {
  const unit = state.agents[ev.agentId ?? ""];
  if (ev.type !== "VAULT_STRIPPED" || !unit) return;
  const words = thoughtBehind(witness.log, unit.agentId, "vault_stripped", ev.epochMin);
  const beat: Beat = {
    id: ev.eventId, kind: "vault_stripped", weight: WEIGHT.vault_stripped, epochMin: ev.epochMin, h3: ev.h3Index ?? unit.h3Index, title, unitId: unit.agentId,
    fact: `That brought it to ${pct(batteryPct(unit, witness.catalogue))} battery.`, ...(words ? { words } : {}),
  };
  tellStory(witness, state, { beat, parties: [partyOf(unit)], opens: "vault" });
}

/** The lines this robot has spoken since something last happened. */
function linesSince(tale: Tale, unitId: string): readonly Beat[] {
  const lastDeed = tale.beats.findLastIndex((b) => b.kind !== "said");
  return tale.beats.slice(lastDeed + 1).filter((b) => b.unitId === unitId);
}

/** Words to or from the hero of a story, as they go out. `taken` are the stories where they already stand beside a deed. */
export function hearStory({ stories }: StoryWitness, state: WorldState, from: AgentUnit, message: string, addressed: readonly string[], taken: readonly string[]): void {
  const { epochMin } = state.clock;
  const names = addressed.flatMap((id) => state.agents[id]?.callsign ?? []);
  const beat = spokenBeat({ fromUnitId: from.agentId, fromCallsign: from.callsign, message, epochMin }, from.h3Index, names);
  for (const tale of stories.tales) {
    const hero = heroOf(tale);
    if (!hero || taken.includes(tale.id)) continue;
    const isOwn = hero.unitId === from.agentId && (names.length > 0 || tale.theme === "trouble");
    const isAbout = hero.unitId !== from.agentId && message.toUpperCase().includes(hero.callsign.toUpperCase());
    const isMeant = isRunning(tale, epochMin) ? isOwn || isAbout : isEpilogue(tale, epochMin) && isAbout;
    if (!isMeant) continue;
    const lines = linesSince(tale, from.agentId);
    const [, second] = lines;
    if (lines.length >= LINES_BETWEEN_DEEDS && second) stories.drop(second.id);
    stories.add(tale.id, beat, [partyOf(from)]);
  }
}

const IS_AN_ANSWER: ReadonlySet<string> = new Set(["refused", "vault_left", "vault_stripped"]);

/** What a robot set out to do after it had said no, or had left something alone. */
export function tellNext({ stories, homes }: StoryWitness, state: WorldState, unit: AgentUnit, action: string, words: Words | undefined): void {
  const { epochMin } = state.clock;
  if (!action) return;
  const answered = unit.directives.findLast((d) => d.acknowledged && epochMin - d.acknowledged.epochMin <= GOES_ON_WITHIN_MIN);
  if (answered) homes.noteDeed(unit.nodeId, answered.directiveId, { epochMin, text: action }, unit.directives.map((d) => d.directiveId));
  const tale = stories.runningOf(unit.agentId, epochMin);
  const last = tale?.beats.findLast((b) => b.kind !== "said");
  if (!tale || !last || !IS_AN_ANSWER.has(last.kind) || epochMin - last.epochMin > GOES_ON_WITHIN_MIN) return;
  stories.add(tale.id, {
    id: `next-${last.id}`, kind: "went_on", weight: WEIGHT.went_on, epochMin, h3: unit.h3Index, unitId: unit.agentId,
    title: `What ${unit.callsign} did next: ${action.slice(0, 1).toLowerCase()}${action.slice(1)}`, ...(words && words.text !== last.words?.text ? { words } : {}),
  });
}

