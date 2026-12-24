/** What robots say, made readable: who is spoken to stands beside the words, not inside them. */

import { humanizeAgentText } from "./display-format.js";
import type { WordsView } from "./types.js";

const NAME = "[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)+";
/** Whoever follows a `to`: call signs, the letter a mate goes by, or everybody. */
const LISTENERS = "(?:[A-Z][A-Z0-9-]*|all|everyone|both)(?:(?:\\s*[,/&+]\\s*|\\s+and\\s+)(?:[A-Z][A-Z0-9-]*|all))*";
const OWN_NAME = new RegExp(`^${NAME}\\s*(?:(?:to|->|→|>)\\s*${LISTENERS}\\s*)?:\\s*`);
const TO_WHOM = new RegExp(`^(?:to|To|TO)\\s+${LISTENERS}\\s*:\\s*`);

/** `SOLVANE-X 00:45 UTC: thanks`, `CORVANE-H at the spring`: a speaker that names itself without a colon. */
function withoutSpeaker(words: string, speaker: string): string {
  if (!speaker || !words.startsWith(`${speaker} `)) return words;
  return words.slice(speaker.length + 1).replace(/^\d{1,2}:\d{2}(?:\s*UTC)?\s*:\s*/, "");
}

/** Without the call signs a robot opens with: `VEYRA-X to VEYRA-B: I'm at 48%` is `I'm at 48%`. */
export function bareWords(raw: string, speaker = ""): string {
  const bare = withoutSpeaker(raw.replace(OWN_NAME, "").replace(OWN_NAME, "").replace(TO_WHOM, ""), speaker);
  return humanizeAgentText(bare || raw);
}

/** The same as a sentence of its own. */
export function spokenWords(raw: string, speaker = ""): string {
  const words = bareWords(raw, speaker);
  return `${words.slice(0, 1).toUpperCase()}${words.slice(1)}`;
}

/** Names of places are taken out, call signs it opens with too. */
export function readableWords(words: WordsView): string {
  return words.how === "said" ? spokenWords(words.text, words.who) : humanizeAgentText(words.text);
}

/** Shorter than this a first sentence says too little: `Sorry.` */
const SAYS_LITTLE = 34;

/** The first sentence, and the next one after a very short one. */
export function leadOf(words: string): string {
  const sentences = words.split(/(?<=[.!?])\s+(?=[A-Z0-9“"(])/);
  let lead = "";
  for (const sentence of sentences) {
    lead = lead ? `${lead} ${sentence}` : sentence;
    if (lead.length >= SAYS_LITTLE) break;
  }
  return lead;
}
