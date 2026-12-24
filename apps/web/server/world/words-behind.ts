/** Finds a robot's own words about something in the observer log. Nothing here writes a word itself. */

import type { WorldState } from "@revirra/kernel";
import type { Words } from "./home-log.ts";
import type { ObserverLog } from "./observer-log.ts";

const HOUR = 60;
/** How far back an order may lie whose thought explains what came of it. */
const THOUGHT_REACH_MIN = 12 * HOUR;
const WORDS_REACH_MIN = 24 * HOUR;

/** Notes to oneself are headed like a file ("Watch 4 notebook"): they explain nothing. */
const NOTEBOOK = "nvram_log";

/** Fewer words than this are a label: true, but no line to put over a story. */
const A_SENTENCE = 5;

export const isLabel = (text: string): boolean => text.trim().split(/\s+/).length < A_SENTENCE;

/** The orders behind each kind; for the rest whatever it thought last. */
export const TOOLS: Readonly<Partial<Record<string, readonly string[]>>> = {
  built: ["build"], upgraded: ["service"], gift: ["give", "cargo"], trade: ["cargo", "give"], collected: ["cargo"], taken: ["cargo", "engage"], harm: ["engage", "dismantle"],
  charge: ["service"], woken: ["service"], turned_back: ["abort", "navigate"], refused: ["ack_directive"], vault_left: ["navigate", "scavenge", "survey"], vault_stripped: ["engage"],
};

export function thoughtBehind(log: ObserverLog, unitId: string, kind: string, epochMin: number, after = epochMin - THOUGHT_REACH_MIN - 1): Words | undefined {
  const tools = TOOLS[kind];
  const found = log.thoughts.findLast((t) => t.unitId === unitId && (tools ? tools.includes(t.tool) : t.tool !== NOTEBOOK) && t.epochMin > after && t.epochMin <= epochMin);
  return found?.diagNote ? { who: found.callsign, text: found.diagNote, how: "thought" } : undefined;
}

export type Heard = ObserverLog["transmissions"][number];

/** The last thing one robot told another by name. */
export function lastWordsBetween(log: ObserverLog, fromId: string, toId: string, epochMin: number, reachMin = WORDS_REACH_MIN): Heard | undefined {
  return log.transmissions.findLast((t) => t.fromUnitId === fromId && epochMin - t.epochMin <= reachMin && t.to?.includes(toId));
}

/** The last thing it told anybody of that node, by name. */
export function lastWordsTo(log: ObserverLog, state: WorldState, unitId: string, nodeId: string): Words | undefined {
  const found = log.transmissions.findLast((t) => t.fromUnitId === unitId && state.clock.epochMin - t.epochMin <= WORDS_REACH_MIN && t.to?.some((id) => state.agents[id]?.nodeId === nodeId));
  return found ? { who: found.fromCallsign, text: found.message, how: "said" } : undefined;
}
