/** A robot's own words, as they were. */

import type { ReactElement } from "react";
import { cn } from "../../ui/cn.ts";
import { readableWords } from "../speech.js";
import type { HomeWordsView } from "../types.js";

export function HomeWords(props: { readonly words: HomeWordsView; readonly isBefore?: boolean }): ReactElement {
  const { words } = props;
  const verb = words.how === "said" ? "said" : "thought";
  return (
    <p className="text-[#a3b1c4] wrap-anywhere">
      {words.who} {props.isBefore ? `had ${verb} before` : verb}: <span className={cn(words.how === "said" ? "text-ink" : "text-[#c4b5fd]")}>“{readableWords(words)}”</span>
    </p>
  );
}
