/** Who gets on with whom: what two nodes did to each other, and right below it what they said about it. */

import { useState, type ReactElement } from "react";
import { Button } from "../../ui/button.tsx";
import { CARD_BOX, MUTED } from "../../ui/card.tsx";
import { nodeName } from "../display-format.js";
import { type Pair, pairsOf, relationLines } from "../relations.js";
import { talksOf } from "../talk.js";
import type { UnitView, WorldView } from "../types.js";
import { colorOf, Entries, type Shared, Sides, TalkSection } from "./TalkEntries.js";

const MAX_PAIRS = 8;
/** Lines that show before somebody asks for the rest. */
const PREVIEW = 4;

function PairCard(props: Shared & { readonly pair: Pair }): ReactElement {
  const { pair, units, onShowUnit } = props;
  const [older, setOlder] = useState(false);
  const { relation, talks } = pair;
  const shown = older ? talks : talks.slice(0, 1);
  return (
    <article className={CARD_BOX} style={{ borderLeft: `3px solid ${colorOf(units, pair.nodeIds[0] ?? "")}` }}>
      <Sides nodeIds={pair.nodeIds} units={units} isPrivate={false} />
      {relation ? <ul className="mt-1.5 flex flex-col gap-0.5 text-f14 leading-[1.4]">{relationLines(relation, (id) => nodeName(id, units)).map((line) => <li key={line}>{line}</li>)}</ul> : null}
      {shown.map((talk) => <div key={talk.id} className="mt-2 border-t border-edge pt-1"><Entries talk={talk} preview={PREVIEW} units={units} onShowUnit={onShowUnit} /></div>)}
      {talks.length > shown.length ? <Button size="mini" className="mt-1.5" onClick={() => { setOlder(true); }}>Earlier talks</Button> : null}
      {talks.length === 0 && relation ? <p className={`${MUTED} mt-1.5`}>Last dealt with each other {relation.lastAt}</p> : null}
    </article>
  );
}

function Pairs(props: { readonly pairs: readonly Pair[]; readonly units: readonly UnitView[]; readonly onShowUnit: (unitId: string) => void }): ReactElement {
  const { pairs } = props;
  const [all, setAll] = useState(false);
  if (pairs.length === 0) return <p className={`${MUTED} mb-3.5`}>No two Trusts have dealt with each other yet.</p>;
  return (
    <section className="mb-3.5" aria-label="Between Trusts">
      {(all ? pairs : pairs.slice(0, MAX_PAIRS)).map((pair) => <PairCard key={pair.id} pair={pair} units={props.units} onShowUnit={props.onShowUnit} />)}
      {!all && pairs.length > MAX_PAIRS ? <Button onClick={() => { setAll(true); }}>Show the others</Button> : null}
    </section>
  );
}

export function WithWhomTab(props: { readonly world: WorldView; readonly onShowUnit: (unitId: string) => void }): ReactElement {
  const { ticker, deals = [], relations = [], units, epochMin } = props.world;
  const talks = talksOf(ticker, deals, units, epochMin);
  return (
    <>
      <Pairs pairs={pairsOf(relations, talks)} units={units} onShowUnit={props.onShowUnit} />
      <TalkSection kind="open" talks={talks.filter((t) => t.kind === "open")} units={units} onShowUnit={props.onShowUnit} />
      <TalkSection kind="within" talks={talks.filter((t) => t.kind === "within")} units={units} onShowUnit={props.onShowUnit} />
    </>
  );
}
