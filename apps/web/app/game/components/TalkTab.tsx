/** What robots say to each other and hand each other, one card for each conversation. */

import { useState, type ReactElement } from "react";
import { Button } from "../../ui/button.tsx";
import { CARD_BOX, MUTED } from "../../ui/card.tsx";
import { cn } from "../../ui/cn.ts";
import { clockOf, nodeName } from "../display-format.js";
import { leadOf } from "../speech.js";
import { type DealLine, dealWords, type SpokenLine, type Talk, type TalkKind, talksOf } from "../talk.js";
import type { DealView, UnitView, WorldView } from "../types.js";
import { Icon } from "./Icon.js";

const SECTION: Readonly<Record<TalkKind, string>> = { between: "Between Trusts", open: "To everyone in range", within: "Inside one Trust" };
/** Lines that show before a viewer asks for more: what stays inside a Trust matters least. */
const PREVIEW: Readonly<Record<TalkKind, number>> = { between: 4, open: 2, within: 1 };
const KINDS = ["between", "open", "within"] as const;
/** Cards of one kind that show at first. */
const MAX_CARDS = 8;

interface Shared {
  readonly units: readonly UnitView[];
  readonly onShowUnit: (unitId: string) => void;
}

const colorOf = (units: readonly UnitView[], nodeId: string): string => units.find((u) => u.nodeId === nodeId)?.color ?? "#94a3b8";

/** A name leads to its robot, as long as there is one. */
function Name(props: Shared & { readonly unitId: string; readonly name: string }): ReactElement {
  const unit = props.units.find((u) => u.unitId === props.unitId);
  if (!unit) return <strong>{props.name}</strong>;
  return <button type="button" className="cursor-pointer font-bold underline-offset-2 hover:underline phone:min-h-10" style={{ color: unit.color }} title="Show on the map" onClick={() => { props.onShowUnit(props.unitId); }}>{props.name}</button>;
}

function LineView(props: Shared & { readonly line: SpokenLine }): ReactElement {
  const { line } = props;
  const [open, setOpen] = useState(false);
  const lead = leadOf(line.text); const hasMore = lead.length < line.text.length;
  const words = open || !hasMore ? line.text : lead;
  return (
    <li className="py-[5px]">
      <div className="flex items-baseline gap-1.5">
        <Name units={props.units} onShowUnit={props.onShowUnit} unitId={line.unitId} name={line.speaker} />
        {line.to.length > 0 ? <span className={cn(MUTED, "min-w-0 truncate")}>to {line.to.join(", ")}</span> : null}
        <span className={cn(MUTED, "ml-auto shrink-0")}>{clockOf(line.epochLabel)}</span>
      </div>
      {hasMore ? (
        <button type="button" className={cn("block w-full cursor-pointer text-left leading-[1.45] wrap-anywhere hover:text-white phone:min-h-10", line.isWarning ? "text-warn" : "text-ink")} aria-expanded={open} onClick={() => { setOpen((v) => !v); }}>
          {words} <span className={MUTED}>{open ? "Less" : "More"}</span>
        </button>
      ) : <p className={cn("leading-[1.45] wrap-anywhere", line.isWarning ? "text-warn" : "text-ink")}>{words}</p>}
    </li>
  );
}

function dealIcon({ kind }: DealView): "handshake" | "bolt" | "box" {
  return kind === "trade" || kind === "gift" ? "handshake" : kind === "charge" ? "bolt" : "box";
}

/** A deal between Trusts stands out from the talk around it; one inside a Trust is a line like the others. */
function DealRow(props: { readonly line: DealLine; readonly onShow: (unitId: string) => void }): ReactElement {
  const { deal, epochLabel } = props.line;
  const { gave, got } = dealWords(deal);
  return (
    <li className="py-[5px]">
      <button type="button" title="Show on the map" onClick={() => { props.onShow(deal.byUnitId); }} className={cn("flex w-full cursor-pointer items-start gap-2 text-left leading-[1.4] phone:min-h-10", deal.isInternal ? MUTED : "rounded-[7px] border border-[#fde047]/60 bg-[#fde047]/10 px-2.5 py-2 hover:bg-[#fde047]/16")}>
        <span className={cn("mt-0.5", deal.isInternal ? "" : "text-[#fde047]")}><Icon name={dealIcon(deal)} size={deal.isInternal ? 13 : 16} /></span>
        {deal.isInternal ? <span>{gave} {got}</span> : <span className="font-bold">{gave}{got ? <><br />{got}</> : null}</span>}
        <span className={cn(MUTED, "ml-auto shrink-0")}>{clockOf(epochLabel)}</span>
      </button>
    </li>
  );
}

function Sides(props: { readonly talk: Talk; readonly units: readonly UnitView[] }): ReactElement {
  const { talk, units } = props;
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-f13 font-bold">
      {talk.nodeIds.map((id, i) => <span key={id} className="inline-flex items-center gap-1.5">{i > 0 ? <span className={MUTED}>and</span> : null}<span className="size-2.5 flex-none rounded-full" style={{ background: colorOf(units, id) }} />{nodeName(id, units)}</span>)}
      {talk.isPrivate ? <span className={cn(MUTED, "font-normal")}>on a private channel</span> : null}
    </div>
  );
}

function TalkCard(props: Shared & { readonly talk: Talk }): ReactElement {
  const { talk, units, onShowUnit } = props;
  const [open, setOpen] = useState(false);
  const hidden = open ? 0 : Math.max(0, talk.entries.length - PREVIEW[talk.kind]);
  return (
    <article className={CARD_BOX} style={{ borderLeft: `3px solid ${colorOf(units, talk.nodeIds[0] ?? "")}` }}>
      <Sides talk={talk} units={units} />
      {hidden > 0 ? <Button size="mini" className="mt-1.5" onClick={() => { setOpen(true); }}>{`Show ${String(hidden)} earlier`}</Button> : null}
      <ol className="divide-y divide-edge">
        {talk.entries.slice(hidden).map((entry) => (entry.kind === "deal" ? <DealRow key={entry.id} line={entry} onShow={onShowUnit} /> : <LineView key={entry.id} line={entry} units={units} onShowUnit={onShowUnit} />))}
      </ol>
    </article>
  );
}

function Section(props: Shared & { readonly kind: TalkKind; readonly talks: readonly Talk[] }): ReactElement | null {
  const [all, setAll] = useState(false);
  const { talks, kind } = props;
  if (talks.length === 0) return null;
  return (
    <section className="mb-3.5" aria-label={SECTION[kind]}>
      <h4 className="mb-1.5 text-f13 font-bold text-muted">{SECTION[kind]}</h4>
      {(all ? talks : talks.slice(0, MAX_CARDS)).map((talk) => <TalkCard key={talk.id} talk={talk} units={props.units} onShowUnit={props.onShowUnit} />)}
      {!all && talks.length > MAX_CARDS ? <Button onClick={() => { setAll(true); }}>Show older ones</Button> : null}
    </section>
  );
}

export function TalkTab(props: { readonly world: WorldView; readonly onShowUnit: (unitId: string) => void }): ReactElement {
  const { ticker, deals, units, epochMin } = props.world;
  const talks = talksOf(ticker, deals ?? [], units, epochMin);
  if (talks.length === 0) return <p className={MUTED}>Nobody has said or handed over anything yet.</p>;
  return <>{KINDS.map((kind) => <Section key={kind} kind={kind} talks={talks.filter((t) => t.kind === kind)} units={units} onShowUnit={props.onShowUnit} />)}</>;
}
