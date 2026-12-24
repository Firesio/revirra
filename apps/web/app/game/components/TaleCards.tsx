/** The stories of the world as a list: each opens the player. */

import type { ReactElement } from "react";
import { Button } from "../../ui/button.tsx";
import { CARD_BOX, MUTED } from "../../ui/card.tsx";
import { cn } from "../../ui/cn.ts";
import { leadOf, readableWords } from "../speech.js";
import { endingOf } from "../tale.js";
import type { TaleView } from "../types.js";
import { Icon } from "./Icon.js";

export interface TaleCardsProps {
  readonly tales: readonly TaleView[];
  readonly seen: readonly string[];
  readonly onPlay: (id: string) => void;
  readonly onShareTale: (tale: TaleView) => void;
}

const TONE = { lost: "text-danger", good: "text-teal", open: "text-warn" } as const;

function TaleCard(props: { readonly tale: TaleView; readonly isNew: boolean; readonly onPlay: () => void; readonly onShare: () => void }): ReactElement {
  const { tale, isNew } = props;
  const ending = endingOf(tale); const { quote } = tale;
  return (
    <article className={CARD_BOX}>
      <div className="flex items-center justify-between gap-2 text-f13">
        <span className="flex items-center gap-1.5">{tale.cast.slice(0, 4).map((c) => <span key={c.unitId} title={c.callsign} className="size-2.5 rounded-full" style={{ background: c.color }} />)}{ending ? <strong className={TONE[ending.tone]}>{ending.label}</strong> : null}</span>
        <span className="text-muted">{tale.lastLabel}</span>
      </div>
      <h4 className="mt-1 text-f16 leading-[1.3] font-bold wrap-anywhere">{tale.title}</h4>
      {quote ? <p className={cn("mt-1 leading-[1.45] wrap-anywhere", quote.how === "said" ? "text-ink" : "text-[#c4b5fd]")}><span className="text-muted">{quote.who} {quote.how === "said" ? "said" : "thought"}:</span> “{leadOf(readableWords(quote))}”</p> : null}
      <div className="mt-2 flex items-center gap-[5px]">
        <Button variant={isNew ? "primary" : "default"} onClick={props.onPlay}><Icon name="play" size={13} />{isNew ? "Watch" : "Watch again"}</Button>
        <Button size="icon" title="Share this story" aria-label={`Share: ${tale.title}`} onClick={props.onShare}><Icon name="share" size={14} /></Button>
      </div>
    </article>
  );
}

export function TaleCards(props: TaleCardsProps): ReactElement {
  if (props.tales.length === 0) return <p className={cn(MUTED, "mb-3.5")}>No story has come together yet. One begins when a robot is in trouble, refuses an order, or deals with a stranger.</p>;
  return <>{props.tales.map((t) => <TaleCard key={t.id} tale={t} isNew={!props.seen.includes(t.id)} onPlay={() => { props.onPlay(t.id); }} onShare={() => { props.onShareTale(t); }} />)}</>;
}
