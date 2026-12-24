/** A robot's own words, as they were. */

import type { ReactElement } from "react";
import { cn } from "../../ui/cn.ts";
import { humanizeAgentText } from "../display-format.js";
import { spokenWords } from "../speech.js";
import type { HomeWordsView } from "../types.js";

/** Names of places are taken out, call signs it opens with too. */
export function readable(words: HomeWordsView): string {
  return words.how === "said" ? spokenWords(words.text, words.who) : humanizeAgentText(words.text);
}

export function HomeWords(props: { readonly words: HomeWordsView; readonly isBefore?: boolean }): ReactElement {
  const { words } = props;
  const verb = words.how === "said" ? "said" : "thought";
  return (
    <p className="text-[#a3b1c4] wrap-anywhere">
      {words.who} {props.isBefore ? `had ${verb} before` : verb}: <span className={cn(words.how === "said" ? "text-ink" : "text-[#c4b5fd]")}>“{readable(words)}”</span>
    </p>
  );
}
