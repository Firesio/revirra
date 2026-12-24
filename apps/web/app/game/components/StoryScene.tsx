/** One scene: when and where, what happened, and what somebody said or kept to itself. */

import type { ReactElement } from "react";
import { cn } from "../../ui/cn.ts";
import { humanizeAgentText } from "../display-format.js";
import { readableWords } from "../speech.js";
import { sceneIcon } from "../tale.js";
import type { SceneView, TaleDetail, WordsView } from "../types.js";
import { Icon } from "./Icon.js";

const LONG_QUOTE = 170;

/** The difference between the two is what there is to see here: said to others, or thought while no other robot could hear it. */
function Quote(props: { readonly words: WordsView; readonly color: string | undefined; readonly heading: string | undefined }): ReactElement {
  const { words } = props;
  const isThought = words.how !== "said"; const text = readableWords(words);
  const who = props.heading ?? `${words.who} said`; const channel = "over the radio";
  return (
    <figure className="border-l-[3px] pl-4 phone:pl-3" style={{ borderColor: isThought ? "#a78bfa" : props.color ?? "#2dd4bf" }}>
      <figcaption className={cn("flex items-center gap-1.5 text-f14", isThought ? "text-[#c4b5fd]" : "text-[#cbd5e1]")}><Icon name={isThought ? "thought" : "radio"} size={14} /><strong>{isThought ? words.who : who.replace(` ${channel}`, "")}</strong> {isThought ? "thought, unheard by the others" : channel}</figcaption>
      <blockquote className={cn("mt-1 max-h-[32vh] overflow-y-auto leading-[1.4] text-pretty wrap-anywhere", isThought ? "text-[#ddd6fe]" : "text-ink", text.length > LONG_QUOTE ? "text-[1.06rem]" : "text-[clamp(1.12rem,2vw,1.45rem)]")}>“{text}”</blockquote>
    </figure>
  );
}

export function StoryScene(props: { readonly scene: SceneView; readonly cast: TaleDetail["cast"] }): ReactElement {
  const { scene, cast } = props;
  // Where somebody only spoke, the words are the scene.
  const isTalk = scene.kind === "said" && scene.words !== undefined;
  const colorOf = (who: string | undefined): string | undefined => cast.find((c) => c.callsign === who)?.color;
  return (
    <article aria-live="polite" className="flex flex-col gap-2.5 opacity-100 transition-opacity duration-500 starting:opacity-0">
      <p className="flex flex-wrap gap-x-2.5 text-f14 text-[#cbd5e1]"><strong className="tabular-nums">{scene.epochLabel}</strong><span>{scene.place}</span></p>
      {isTalk ? null : <h2 className="flex items-start gap-2.5 text-[1.19rem] leading-[1.3] font-bold wrap-anywhere"><span className="mt-1 shrink-0" style={{ color: cast.find((c) => c.unitId === scene.unitId)?.color }}><Icon name={sceneIcon(scene.kind)} size={18} /></span>{humanizeAgentText(scene.title)}</h2>}
      {scene.before ? <p className="text-f15 text-[#cbd5e1] wrap-anywhere">{scene.before.who} had {scene.before.how === "said" ? "said" : "thought"} before: “{readableWords(scene.before)}”</p> : null}
      {scene.fact ? <p className="text-f15 text-[#cbd5e1]">{humanizeAgentText(scene.fact)}</p> : null}
      {scene.words ? <Quote words={scene.words} color={colorOf(scene.words.who)} heading={isTalk ? scene.title : undefined} /> : null}
    </article>
  );
}
