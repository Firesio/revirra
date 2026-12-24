/** A robot's story: what it is doing now and why, then what it did and said. Thoughts stay folded until asked for. */

import { useState, type ReactElement } from "react";
import { Button } from "../../ui/button.tsx";
import { CARD_BOX, MUTED } from "../../ui/card.tsx";
import { Meter } from "../../ui/meter.tsx";
import { humanizeAgentText } from "../display-format.js";
import { spokenWords } from "../speech.js";
import type { StoryMomentView, UnitView } from "../types.js";
import { jobText, resolveUnitStatus, taskProgressRatio } from "../unit-status-badge.js";
import { Icon } from "./Icon.js";

const ACTION = "flex items-center gap-1.5 text-f14 font-bold leading-[1.35]";

/** Private reasoning, cut to two lines. Pressing it opens the rest. */
export function Thought(props: { readonly text: string }): ReactElement | null {
  const [open, setOpen] = useState(false);
  if (!props.text) return null;
  return (
    <button type="button" data-thought="" className="mt-[5px] flex w-full cursor-pointer gap-[7px] text-left text-f14 leading-[1.45] wrap-anywhere text-[#b9a9e8] hover:text-[#ddd6fe] phone:min-h-10" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
      <Icon name="thought" size={14} /><span className={open ? "" : "line-clamp-2"}>{humanizeAgentText(props.text)}</span>
    </button>
  );
}

/** Words said aloud, marked when only its own side could hear them. */
export function Speech(props: { readonly text: string; readonly channel?: string | undefined }): ReactElement {
  const secret = props.channel !== undefined && /private|node/i.test(props.channel);
  return (
    <div className="mt-[5px] flex gap-[7px] leading-[1.45] wrap-anywhere text-ink" title={secret ? "Only its own side heard this over the radio. You can read it because you watch from outside." : undefined}>
      <span className="mt-[3px] text-teal"><Icon name="radio" size={14} /></span>
      <span>“{spokenWords(props.text)}”{secret ? <em className="text-f13 text-warn not-italic"> · said privately</em> : null}</span>
    </div>
  );
}

function NowCard(props: { readonly unit: UnitView }): ReactElement {
  const { unit } = props;
  const status = resolveUnitStatus(unit);
  const progress = taskProgressRatio(unit);
  return (
    <div className={CARD_BOX}>
      <div className={ACTION} style={{ color: status.border }}><Icon name={status.icon} size={15} />{jobText(unit)}</div>
      {progress !== undefined ? <Meter className="mt-[7px]" pct={Math.round(progress * 100)} /> : null}
      <Thought text={unit.latestThought ?? ""} />
    </div>
  );
}

function StoryMoment(props: { readonly entry: StoryMomentView; readonly thought: string; readonly onExport: () => void }): ReactElement {
  const { entry } = props;
  return (
    <li className="border-t border-edge px-0.5 py-2.5 first:border-t-0">
      <div className="flex items-center justify-between gap-2">
        <span className={MUTED}>{entry.epochLabel}</span>
        {entry.radio && entry.thought ? <Button size="mini" className="phone:min-w-10" title="Share card: what it said and what it thought" aria-label="Share card" onClick={props.onExport}><Icon name="share" size={13} /></Button> : null}
      </div>
      {entry.action ? <div className={ACTION}>{humanizeAgentText(entry.action)}</div> : null}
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
      {timeline?.length === 0 ? <p className={MUTED}>It has not done or said anything yet.</p> : null}
      <ol>
        {timeline?.map((entry) => <StoryMoment key={entry.id} entry={entry} thought={entry.thought === unit.latestThought ? "" : entry.thought} onExport={() => { props.onExport(entry); }} />)}
      </ol>
    </>
  );
}
