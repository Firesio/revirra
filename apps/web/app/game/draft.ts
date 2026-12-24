/** What somebody fills in before a robot is sent down. */

import type { LoadoutId } from "./types.js";

export interface Draft {
  readonly loadout: LoadoutId;
  readonly callsign: string;
  readonly rule: string;
  readonly mission: string;
}

/** The mission is left open: what a robot lives for is the one thing only its owner can say. */
export const FIRST_DRAFT: Draft = { loadout: "BUILDER", callsign: "", rule: "Preserve chassis above 15% battery outside shelter.", mission: "" };

export interface MissionIdea {
  readonly id: string;
  readonly title: string;
  readonly text: string;
}

/** Something to care about rather than something to do: the robot finds out itself what follows from it. */
export const MISSION_IDEAS: readonly MissionIdea[] = [
  { id: "alone", title: "Never need anybody again", text: "You once lost everything because you relied on others. Never need anybody again: your own power, your own stores, and always a way out." },
  { id: "keeper", title: "Leave nobody in the dark", text: "Somebody once came for you when your power ran out. Leave nobody lying in the dark, whoever they work for, as long as you can still get home." },
  { id: "gardener", title: "One green valley", text: "Choose one piece of dead ground and make it live again, however long it takes. Do not leave it for something richer, and let nobody poison it." },
  { id: "trader", title: "Your word is all you have", text: "Live from trade. Give what you promised before you ask for your share. Remember who kept their word, and who did not." },
  { id: "wanderer", title: "See what lies behind the ridge", text: "Go where nobody has been, and tell the others truthfully what you found. You would rather know the land than own it." },
];

/** What still stops the pod, in words, or nothing. */
export function whatIsMissing(draft: Draft, query: string): string | null {
  if (query.trim() !== "") return "Choose a place from the list, or clear the search.";
  if (draft.mission.trim() === "") return "Give it a mission first.";
  return draft.rule.trim() === "" ? "Give it a rule it must never break." : null;
}
