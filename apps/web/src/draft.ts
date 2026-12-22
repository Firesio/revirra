/** What somebody fills in before a robot is sent down. */

import type { LoadoutId } from "./types.js";

export interface Draft {
  readonly loadout: LoadoutId;
  readonly callsign: string;
  readonly rule: string;
  readonly mission: string;
}

export const FIRST_DRAFT: Draft = { loadout: "BUILDER", callsign: "", rule: "Preserve chassis above 15% battery outside shelter.", mission: "Expand clean power and revive acid-scarred soil." };

/** What still stops the pod, in words, or nothing. */
export function whatIsMissing(draft: Draft, query: string): string | null {
  if (query.trim() !== "") return "Choose a place from the list, or clear the search.";
  if (draft.mission.trim() === "") return "Give it a mission.";
  return draft.rule.trim() === "" ? "Give it a rule it must never break." : null;
}
