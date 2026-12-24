/** How a story of the world is played: how long each scene stays, which one comes first, and how it ended. */

import * as z from "zod/mini";
import type { IconName } from "./icons.js";
import type { SceneView, TaleView } from "./types.js";

const WORD_MS = 270;
/** The flight there, and a look around. */
const SETTLE_MS = 2200;
const SHORTEST_MS = 4000;
const LONGEST_MS = 11_000;
/** A whole story should take no longer than somebody new gives it. */
const WHOLE_MS = 50_000;

const countWords = (text: string | undefined): number => text?.split(/\s+/).filter(Boolean).length ?? 0;

function wantedMs({ title, fact, words, before }: SceneView): number {
  const read = countWords(title) + countWords(fact) + countWords(words?.text) + countWords(before?.text);
  return Math.min(LONGEST_MS, Math.max(SHORTEST_MS, SETTLE_MS + read * WORD_MS));
}

/** How long each scene stays: as long as it takes to read, a long story a little faster. */
export function sceneTimes(scenes: readonly SceneView[]): readonly number[] {
  const wanted = scenes.map(wantedMs);
  const pace = Math.min(1, WHOLE_MS / Math.max(1, wanted.reduce((a, b) => a + b, 0)));
  return wanted.map((ms) => Math.round(Math.max(SHORTEST_MS, ms * pace)));
}

/** Only one of the strongest opens by itself. The rest wait in the Chronicle. */
const OPENS_BY_ITSELF = 3;

export function openingTale(tales: readonly TaleView[], seen: readonly string[]): TaleView | undefined {
  return tales.slice(0, OPENS_BY_ITSELF).find((t) => !seen.includes(t.id));
}

/** After one story: the next that was not seen, else whatever follows in the list. */
export function nextTale(tales: readonly TaleView[], seen: readonly string[], currentId: string): TaleView | undefined {
  const at = tales.findIndex((t) => t.id === currentId);
  const others = [...tales.slice(at + 1), ...tales.slice(0, Math.max(0, at))];
  return tales.find((t) => t.id !== currentId && !seen.includes(t.id)) ?? others[0];
}

const REMEMBERED = 60;

export function parseSeen(raw: string | null): readonly string[] {
  try { return z.safeParse(z.array(z.string()), JSON.parse(raw ?? "[]")).data ?? []; } catch { return []; }
}

export function withSeen(seen: readonly string[], id: string): readonly string[] {
  return [...seen.filter((s) => s !== id), id].slice(-REMEMBERED);
}

interface Ending {
  readonly label: string;
  readonly tone: "lost" | "good" | "open";
}

const ENDINGS: Readonly<Record<string, Ending>> = {
  lost: { label: "Lost for good", tone: "lost" },
  saved: { label: "Somebody came", tone: "good" },
  out: { label: "Got out alone", tone: "good" },
  stranded: { label: "Still waiting for help", tone: "open" },
  open: { label: "Still going on", tone: "open" },
};

/** Nothing for a story that simply came to its end. */
export function endingOf({ ending }: Pick<TaleView, "ending">): Ending | undefined {
  return ENDINGS[ending];
}

const SCENE_ICONS: Readonly<Record<string, IconName>> = {
  trouble: "alert", said: "radio", went_on: "arrow", recovered: "battery", vault_left: "snow", vault_stripped: "bolt", refused: "question", trade: "handshake", gift: "handshake",
  collected: "box", taken: "alert", harm: "alert", charge: "bolt", woken: "bolt", turned_back: "arrow", stranded: "unpowered", lost: "close", built: "hammer", upgraded: "chip", revived: "leaf",
};

export function sceneIcon(kind: string): IconName {
  return SCENE_ICONS[kind] ?? "log";
}
