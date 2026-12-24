/** One thing worth watching: what happens, what the robot says, and what it thinks. */

import type { ReactElement } from "react";
import type { Story } from "../director.js";
import type { UnitView } from "../types.js";
import { Button } from "../../ui/button.tsx";
import { Chips } from "../../ui/card.tsx";
import { cn } from "../../ui/cn.ts";
import { BOTTOM_CARD, STORY_TITLE } from "./bottom-card.js";
import { Icon } from "./Icon.js";
import { Plight } from "./Plight.js";
import { Speech, Thought } from "./UnitStory.js";

export function StoryCard(props: { readonly story: Story; readonly unit: UnitView | undefined; readonly epochMin: number; readonly onOpen: () => void; readonly onNext: () => void; readonly onShare: () => void }): ReactElement {
  const { story } = props;
  return (
    <section className={cn(BOTTOM_CARD, "w-[min(23rem,calc(100vw-24px))] phone:w-auto short:w-[min(23rem,50vw)] short:[&_[data-thought]]:hidden")} aria-label="What is happening" aria-live="polite">
      <div className="flex items-center justify-between gap-2">
        <span className={cn("text-f13 font-bold whitespace-nowrap", story.live ? "text-teal" : "text-muted")}>{story.label}</span>
        {story.place ? <span className="truncate text-f13 text-muted">{story.place}</span> : null}
      </div>
      <div className={cn(STORY_TITLE, "mt-[5px] mb-0.5")}><Icon name={story.icon} size={15} /> {story.headline}</div>
      {props.unit && story.live ? <Plight unit={props.unit} epochMin={props.epochMin} className="mt-1.5" /> : null}
      {story.says ? <Speech text={story.says} channel={story.channel} /> : null}
      <Thought key={story.key} text={story.thinks ?? ""} />
      <Chips className="mt-2.5 select-none">
        {story.unitId ? <Button onClick={props.onOpen}>Go there</Button> : null}
        <Button onClick={props.onNext}>Next</Button>
        {story.says && story.thinks ? <Button size="icon" title="Share what it said and thought" aria-label="Share" onClick={props.onShare}><Icon name="share" size={14} /></Button> : null}
      </Chips>
    </section>
  );
}
