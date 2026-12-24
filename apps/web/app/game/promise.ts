/** What a robot said it would do, beside what it did next. Nobody judges it here: the viewer sees both. */

import { humanizeAgentText } from "./display-format.js";
import { leadOf, spokenWords } from "./speech.js";
import type { StoryMomentView } from "./types.js";

/** Words in which somebody speaks of what they are about to do. "We'll both need charge" is a worry, not a plan. */
const INTENDS = /\b(?:I(?:['’]ll| will| won['’]t| am going| can bring| can give| promise)|I['’]m (?:going|coming|on my way|heading|leaving|bringing|staying)|on my way|heading (?:to|for|back|out)|we(?:['’]ll| will)(?! (?:both |all )?(?:need|be|have)\b))\b/i;
const MAX_DEEDS = 3;

export interface WordAndDeed {
  readonly said: string;
  readonly saidAt: string;
  /** Oldest first; empty while it has done nothing yet. */
  readonly did: readonly string[];
  readonly isPrivate: boolean;
}

const sentenceWithIntent = (text: string): string => text.split(/(?<=[.!?])\s+/).find((s) => INTENDS.test(s)) ?? leadOf(text);

/** `timeline` comes newest first. The latest intention that something followed wins over one still open. */
export function wordAndDeed(timeline: readonly StoryMomentView[], speaker: string): WordAndDeed | null {
  let waiting: WordAndDeed | null = null;
  for (const [i, entry] of timeline.entries()) {
    if (!entry.radio || !INTENDS.test(entry.radio)) continue;
    const did = [...timeline.slice(0, i).flatMap((later) => (later.action ? [humanizeAgentText(later.action)] : []))].reverse();
    const found: WordAndDeed = {
      said: sentenceWithIntent(spokenWords(entry.radio, speaker)), saidAt: entry.epochLabel, did: did.filter((d, at) => d !== did[at - 1]).slice(0, MAX_DEEDS),
      isPrivate: entry.radioChannel !== undefined && /private|node/i.test(entry.radioChannel),
    };
    if (found.did.length > 0) return found;
    waiting ??= found;
  }
  return waiting;
}
