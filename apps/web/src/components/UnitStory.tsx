/** A robot's story: what it is doing now and why, then what it did and said. Thoughts stay folded until asked for. */

import { useState, type ReactElement } from "react";
import { humanizeAgentText } from "../display-format.js";
import type { StoryMomentView, UnitView } from "../types.js";
import { jobText, resolveUnitStatus, taskProgressRatio } from "../unit-status-badge.js";
import { Icon } from "./Icon.js";

/** Private reasoning, cut to two lines. Pressing it opens the rest. */
export function Thought(props: { readonly text: string }): ReactElement | null {
  const [open, setOpen] = useState(false);
  if (!props.text) return null;
  return (
    <button type="button" className={open ? "thought-line open" : "thought-line"} aria-expanded={open} title={open ? "Show less" : "Show the whole thought"} onClick={() => setOpen((v) => !v)}>
      <Icon name="thought" size={14} /><span>{humanizeAgentText(props.text)}</span>
    </button>
  );
}

/** Words said aloud, marked when only its own side could hear them. */
export function Speech(props: { readonly text: string; readonly channel?: string | undefined }): ReactElement {
  const secret = props.channel !== undefined && /private|node/i.test(props.channel);
  return <div className="speech-line" title={secret ? "Only its own side heard this over the radio. You can read it because you watch from outside." : undefined}><Icon name="radio" size={14} /><span>“{humanizeAgentText(props.text)}”{secret ? <em className="speech-private"> · said privately</em> : null}</span></div>;
}

function NowCard(props: { readonly unit: UnitView }): ReactElement {
  const { unit } = props;
  const status = resolveUnitStatus(unit);
  const progress = taskProgressRatio(unit);
  return (
    <div className="card now-card">
      <div className="story-action" style={{ color: status.border }}><Icon name={status.icon} size={15} />{jobText(unit)}</div>
      {progress !== undefined ? <div className="bar-track"><div className="bar-fill" style={{ width: `${String(Math.round(progress * 100))}%` }} /></div> : null}
      <Thought text={unit.latestThought ?? ""} />
    </div>
  );
}

function StoryMoment(props: { readonly entry: StoryMomentView; readonly thought: string; readonly onExport: () => void }): ReactElement {
  const { entry } = props;
  return (
    <li className="story-moment">
      <div className="row-between">
        <span className="muted">{entry.epochLabel}</span>
        {entry.radio && entry.thought ? <button type="button" className="mini-btn" title="Share card: what it said and what it thought" aria-label="Share card" onClick={props.onExport}><Icon name="share" size={13} /></button> : null}
      </div>
      {entry.action ? <div className="story-action">{humanizeAgentText(entry.action)}</div> : null}
      {entry.radio ? <Speech text={entry.radio} channel={entry.radioChannel} /> : null}
      <Thought text={props.thought} />
    </li>
  );
}

export function UnitStory(props: { readonly unit: UnitView; readonly timeline: readonly StoryMomentView[] | null; readonly onExport: (e: StoryMomentView) => void }): ReactElement {
  const { unit, timeline } = props;
  return (
    <>
      <NowCard unit={unit} />
      {timeline?.length === 0 ? <p className="muted">It has not done or said anything yet.</p> : null}
      <ol className="story-list">
        {timeline?.map((entry) => <StoryMoment key={entry.id} entry={entry} thought={entry.thought === unit.latestThought ? "" : entry.thought} onExport={() => { props.onExport(entry); }} />)}
      </ol>
    </>
  );
}
