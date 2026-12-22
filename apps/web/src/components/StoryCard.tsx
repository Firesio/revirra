/** One thing worth watching: what happens, what the robot says, and what it thinks. */

import type { ReactElement } from "react";
import type { Story } from "../director.js";
import { Icon } from "./Icon.js";
import { Speech, Thought } from "./UnitStory.js";

export function StoryCard(props: { readonly story: Story; readonly onOpen: () => void; readonly onNext: () => void; readonly onShare: () => void }): ReactElement {
  const { story } = props;
  return (
    <section className="story-card" aria-label="What is happening" aria-live="polite">
      <div className="row-between">
        <span className={story.live ? "story-when live" : "story-when"}>{story.label}</span>
        {story.place ? <span className="story-place">{story.place}</span> : null}
      </div>
      <div className="story-title"><Icon name={story.icon} size={15} /> {story.headline}</div>
      {story.says ? <Speech text={story.says} channel={story.channel} /> : null}
      <Thought key={story.key} text={story.thinks ?? ""} />
      <div className="chip-row">
        {story.unitId ? <button type="button" className="btn" onClick={props.onOpen}>Follow</button> : null}
        <button type="button" className="btn" onClick={props.onNext}>Next</button>
        {story.says && story.thinks ? <button type="button" className="btn btn-icon" title="Share what it said and thought" aria-label="Share" onClick={props.onShare}><Icon name="share" size={14} /></button> : null}
      </div>
    </section>
  );
}
