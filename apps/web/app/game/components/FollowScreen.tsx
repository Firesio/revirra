/** What became of the robots somebody follows, for whoever has no robot of their own: the home screen of a stranger. */

import type { ReactElement } from "react";
import { Button } from "../../ui/button.tsx";
import { Screen } from "../../ui/dialog.tsx";
import { humanizeAgentText } from "../display-format.js";
import { type FollowNews, headlineMoment } from "../follows.js";
import { leadOf, readableWords } from "../speech.js";
import type { UnitView } from "../types.js";
import { jobText } from "../unit-status-badge.js";
import { awayWords } from "../visits.js";
import { BigLine, HEADING, PAGE, SOFT } from "./home-look.js";
import { Icon } from "./Icon.js";
import { MomentStory } from "./MomentStory.js";
import type { Follows } from "./use-follows.js";
import type { Moves } from "./use-moves.js";

export interface FollowScreenProps {
  readonly follows: Follows;
  readonly epochMin: number;
  /** Whoever has robots of their own needs no invitation to send one. */
  readonly hasOwn: boolean;
  readonly units: readonly UnitView[];
  readonly moves: Moves;
  readonly onJoin: () => void;
  readonly onClose: () => void;
}

function standing(news: FollowNews, unit: UnitView | undefined): string {
  if (news.isLost) return "is gone for good.";
  if (!unit) return "is not on the ground any more.";
  if (unit.plight) return `${humanizeAgentText(unit.plight.text)}.`;
  return `${unit.transit ? "is in the air" : `is at ${unit.place}`}. Now: ${jobText(unit)}.`;
}

function One(props: { readonly news: FollowNews; readonly unit: UnitView | undefined; readonly isAllQuiet: boolean; readonly moves: Moves; readonly onLeave: () => void }): ReactElement {
  const { news, unit, moves } = props;
  return (
    <section aria-label={news.callsign}>
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 pb-3">
        <h2 className="text-[1.19rem] leading-[1.4]"><strong style={{ color: unit?.color }}>{news.callsign}</strong> <span className="text-[#cbd5e1]">{standing(news, unit)}</span></h2>
        <div className="flex gap-2">
          {unit ? <Button onClick={() => { moves.showUnit(unit.unitId); }}>Watch it now</Button> : null}
          <Button onClick={props.onLeave}>Stop following</Button>
        </div>
      </div>
      {news.moments.length === 0 ? (props.isAllQuiet ? null : <p className={SOFT}>Nothing new about it.</p>) : <ol>{news.moments.map((m) => <MomentStory key={m.id} moment={m} unit={unit} moves={moves} />)}</ol>}
    </section>
  );
}

function Top(props: FollowScreenProps & { readonly news: readonly FollowNews[] }): ReactElement {
  const { follows, news } = props;
  const first = headlineMoment(news);
  const isLoss = first?.kind === "lost";
  const text = !first ? "Nothing new from them yet." : first.words && !isLoss ? `“${leadOf(readableWords(first.words))}”` : `${humanizeAgentText(first.title)}.`;
  return (
    <header className={`${PAGE} flex flex-col gap-4 pt-6 pb-10 phone:pt-3.5 phone:pb-7`}>
      <div className="flex items-start justify-between gap-4">
        <p className="pt-1.5 text-[#cbd5e1]">{follows.sinceMin === undefined ? "The robots you follow, and what stood out lately." : awayWords(follows.awayMs, props.epochMin - follows.sinceMin)}</p>
        <Button className="min-h-10" onClick={props.onClose}><Icon name="earth" size={15} />To the map</Button>
      </div>
      <BigLine text={text} />
      {first ? <p className="text-[#cbd5e1]">{first.words && !isLoss ? `${first.words.who}, ` : ""}{first.epochLabel}</p> : null}
    </header>
  );
}

function Nobody(props: { readonly onClose: () => void }): ReactElement {
  return (
    <div className="mx-auto flex min-h-full max-w-[40ch] flex-col items-start justify-center gap-4 px-5">
      <p className="text-[1.19rem]">You follow nobody yet. Open a robot on the map and press Follow: no account needed. When you come back, you find here what became of it.</p>
      <Button variant="primary" onClick={props.onClose}>To the map</Button>
    </div>
  );
}

export function FollowScreen(props: FollowScreenProps): ReactElement {
  const { follows, units, moves } = props;
  // Whoever was just left is gone from the list before the news is read again.
  const news = follows.news?.filter((n) => follows.has(n.unitId));
  return (
    <Screen title="Robots you follow" fallbackFocus="[data-following]" onClose={props.onClose}>
      {follows.list.length === 0 ? <Nobody onClose={props.onClose} /> : !news ? <p className="p-10 text-[1.19rem]">Looking for them…</p> : (
        <main className="pb-[calc(56px+env(safe-area-inset-bottom))]">
          <Top {...props} news={news} />
          <div className={`${PAGE} flex flex-col gap-10`}>
            {news.map((n) => <One key={n.unitId} news={n} unit={units.find((u) => u.unitId === n.unitId)} isAllQuiet={news.every((x) => x.moments.length === 0)} moves={moves} onLeave={() => { follows.toggle(n); }} />)}
            {props.hasOwn ? null : <div className="flex flex-col items-start gap-2.5 border-t border-[#283142] pt-7">
              <h2 className={HEADING}>One of them could listen to you</h2>
              <p className="max-w-[56ch]">You can send a robot of your own down here. You give it a mission in your own words, and your own AI decides what to make of it.</p>
              <Button variant="primary" onClick={props.onJoin}>Send your own</Button>
            </div>}
          </div>
        </main>
      )}
    </Screen>
  );
}
