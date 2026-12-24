/** What an owner sees first on coming back: one line in a robot's own words, the home, and what happened meanwhile. */

import { useState, type ReactElement } from "react";
import { Button, buttonClass } from "../../ui/button.tsx";
import { cn } from "../../ui/cn.ts";
import { Screen } from "../../ui/dialog.tsx";
import { Textarea } from "../../ui/field.tsx";
import type { Option } from "../../ui/segmented.ts";
import { ToggleGroup } from "../../ui/toggle-group.tsx";
import { formatOrder, humanizeAgentText, nodeName } from "../display-format.js";
import { leadOf } from "../speech.js";
import type { SponsorSession } from "../sponsor-client.js";
import { spriteUrl, unitSpriteKey } from "../sprite-atlas.js";
import type { HomeMomentView, HomeOpenView, HomeToldView, HomeView, UnitView } from "../types.js";
import { awayWords, realWait } from "../visits.js";
import { HomeScene } from "./HomeScene.js";
import { HomeWords, readable } from "./HomeWords.js";
import { Icon } from "./Icon.js";
import type { Home } from "./use-home.js";
import type { Moves } from "./use-moves.js";

const SOFT = "text-[#a3b1c4]";
const HEADING = "text-f16 font-bold text-[#a3b1c4]";
/** The display face holds no other signs than these. */
const PLAIN_LATIN = /^[\x20-\x7e‘’“”…]*$/;
const LONG_LINE = 90;
const NO_COLOR = "#94a3b8";

interface Headline {
  readonly text: string;
  readonly by: string;
}

/** The robot speaks for itself. Only when none did does the page say what happened. */
function headlineOf({ moments, headline }: HomeView): Headline {
  if (headline) return { text: `“${leadOf(readable(headline))}”`, by: `${headline.who}, ${headline.epochLabel}` };
  const last = moments.at(-1);
  return last ? { text: `${humanizeAgentText(last.title)}.`, by: last.epochLabel } : { text: "Nothing stood out while you were away.", by: "" };
}

function Sky(props: { readonly view: HomeView; readonly awayMs: number | undefined; readonly name: string; readonly color: string; readonly onClose: () => void }): ReactElement {
  const { view } = props;
  const line = headlineOf(view);
  const passed = view.sinceMin === undefined ? undefined : view.epochMin - view.sinceMin;
  return (
    <header className="relative mx-auto flex max-w-[1200px] flex-col gap-4 px-10 pt-6 phone:gap-3 phone:px-5 phone:pt-3.5">
      <div className="flex items-start justify-between gap-4">
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1 pt-1.5 text-[#cbd5e1]"><span aria-hidden="true" className="size-3 rounded-full" style={{ background: props.color }} /><strong className="text-ink">{props.name}</strong><span>{awayWords(props.awayMs, passed)}</span></p>
        <Button className="min-h-10" onClick={props.onClose}><Icon name="earth" size={15} />To the map</Button>
      </div>
      <h1 className={cn("max-w-[30ch] leading-[1.18] font-bold text-balance wrap-anywhere", PLAIN_LATIN.test(line.text) && "font-display", line.text.length > LONG_LINE ? "text-[clamp(1.4rem,2.6vw,2.1rem)]" : "text-[clamp(1.7rem,4vw,3rem)]")}>{line.text}</h1>
      <p className="text-[#cbd5e1]">{line.by}</p>
    </header>
  );
}

function Story(props: { readonly moment: HomeMomentView; readonly unit: UnitView | undefined; readonly moves: Moves }): ReactElement {
  const { moment: m, unit } = props;
  return (
    <li className="grid grid-cols-[84px_minmax(0,1fr)] gap-5 border-t border-[#283142] py-5 phone:grid-cols-[56px_minmax(0,1fr)] phone:gap-3.5">
      <div>{unit ? <img src={spriteUrl(unitSpriteKey(unit.loadout))} alt="" width={256} height={256} className="block h-auto w-full" /> : null}</div>
      <div className="flex flex-col items-start gap-1.5">
        <span className={cn(SOFT, "text-f14")}>{m.epochLabel}</span>
        <h3 className="text-[1.19rem] leading-[1.3] font-bold wrap-anywhere">{humanizeAgentText(m.title)}</h3>
        {m.before ? <HomeWords words={m.before} isBefore /> : null}
        {m.fact ? <p className="text-[#cbd5e1]">{humanizeAgentText(m.fact)}</p> : null}
        {m.words ? <HomeWords words={m.words} /> : null}
        <Button className="mt-1" onClick={() => { props.moves.showPoint({ lat: m.lat, lon: m.lon }); }}>Show on the map</Button>
      </div>
    </li>
  );
}

function Stories(props: { readonly view: HomeView; readonly units: readonly UnitView[]; readonly moves: Moves }): ReactElement {
  const { moments, moreMoments } = props.view;
  return (
    <section className="flex min-w-0 flex-[999_1_560px] flex-col gap-3 phone:basis-[300px]">
      <h2 className={HEADING}>{props.view.sinceMin === undefined ? "What happened" : "While you were away"}</h2>
      {moments.length === 0 ? <p>They kept working. The Chronicle has everything they said.</p> : null}
      <ol>{moments.map((m) => <Story key={m.id} moment={m} unit={props.units.find((u) => u.unitId === m.unitId)} moves={props.moves} />)}</ol>
      {moreMoments > 0 ? <p className={SOFT}>{moreMoments} smaller {moreMoments === 1 ? "thing" : "things"} happened too.</p> : null}
    </section>
  );
}

function Told(props: { readonly told: readonly HomeToldView[] }): ReactElement | null {
  if (props.told.length === 0) return null;
  return (
    <section className="flex flex-col gap-2.5">
      <h2 className={HEADING}>What you told them</h2>
      <ul className="flex flex-col gap-3.5">
        {props.told.map((t) => (
          <li key={t.id} className="wrap-anywhere">
            <p className="text-[1.1rem] leading-[1.4]">{t.text}</p>
            {t.to.map((l) => <p key={l.callsign} className={SOFT}>{l.status ? `${l.callsign}: ${formatOrder(l.status).toLowerCase()}` : `${l.callsign}’s mission`}{l.reason ? <> <span className="text-ink">“{humanizeAgentText(l.reason)}”</span></> : null}</p>)}
          </li>
        ))}
      </ul>
    </section>
  );
}

function StillOpen(props: { readonly open: readonly HomeOpenView[]; readonly epochMin: number; readonly moves: Moves }): ReactElement | null {
  if (props.open.length === 0) return null;
  return (
    <section className="flex flex-col gap-2.5">
      <h2 className={HEADING}>Still open</h2>
      {props.open.map((o) => (
        <div key={o.id} className="flex flex-col items-start gap-1">
          <strong className="text-[1.06rem] leading-[1.35]">{humanizeAgentText(o.title)}</strong>
          {o.detail ? <p className="text-[#cbd5e1]">{humanizeAgentText(o.detail)}</p> : null}
          {o.dueMin !== undefined && o.dueMin > props.epochMin ? <p className="font-bold text-warn">In {realWait(o.dueMin - props.epochMin)}</p> : null}
          <Button className="mt-1" onClick={() => { props.moves.showPoint({ lat: o.lat, lon: o.lon }); }}>Show on the map</Button>
        </div>
      ))}
    </section>
  );
}

const EVERYBODY = "all";

function SayMore(props: { readonly units: readonly UnitView[]; readonly onTell: (unitIds: readonly string[], text: string) => Promise<boolean>; readonly onSent: () => void }): ReactElement | null {
  const { units } = props;
  const [draft, setDraft] = useState("");
  const [to, setTo] = useState(EVERYBODY);
  const [isSending, setIsSending] = useState(false);
  if (units.length === 0) return null;
  const options: readonly Option<string>[] = [{ id: EVERYBODY, label: "All" }, ...units.map((u) => ({ id: u.unitId, label: u.callsign.split("-").at(-1) ?? u.callsign }))];
  const listeners = units.filter((u) => to === EVERYBODY || u.unitId === to);
  const send = async (): Promise<void> => {
    setIsSending(true);
    const isSent = await props.onTell(listeners.map((u) => u.unitId), draft.trim());
    setIsSending(false);
    if (isSent) { setDraft(""); props.onSent(); }
  };
  return (
    <form className="flex flex-col items-start gap-2.5" onSubmit={(e) => { e.preventDefault(); void send(); }}>
      <label htmlFor="home-words" className={HEADING}>Say one more thing</label>
      {units.length > 1 ? <ToggleGroup label="To whom" options={options} value={to} onChange={setTo} className="w-full" /> : null}
      <Textarea id="home-words" rows={3} maxLength={200} className="text-f16" placeholder={listeners.length === 1 ? `To ${listeners[0]?.callsign ?? "it"}` : "To all of them"} value={draft} onChange={(e) => { setDraft(e.target.value); }} />
      <p className={cn(SOFT, "text-f14")}>It gets there in about 2 minutes. They decide for themselves whether to follow it.</p>
      <Button type="submit" variant="primary" disabled={isSending || draft.trim().length === 0}>{isSending ? "Sending…" : "Send"}</Button>
    </form>
  );
}

export interface HomeScreenProps {
  readonly session: SponsorSession;
  readonly home: Home;
  /** The owner's own robots. */
  readonly units: readonly UnitView[];
  /** Everybody on Earth: strangers have a part in the stories. */
  readonly everybody: readonly UnitView[];
  readonly moves: Moves;
  readonly onTell: (unitIds: readonly string[], text: string) => Promise<boolean>;
  readonly onClose: () => void;
}

/** The link was opened without a session, or the answer is not here yet. */
function NoHome(props: HomeScreenProps): ReactElement {
  const { status } = props.session;
  const hasFailed = status === "unavailable" || props.home.hasFailed;
  return (
    <div className="mx-auto flex min-h-full max-w-[40ch] flex-col items-start justify-center gap-4 px-5">
      <p className="text-[1.19rem]">{status === "anonymous" ? "Sign in to see your home." : hasFailed ? "Your home cannot be reached right now." : "Looking home…"}</p>
      <div className="flex gap-2">
        {status === "anonymous" ? <a className={buttonClass("primary")} href={`/auth/login?return_to=${encodeURIComponent("/play?home=1")}`}>Sign in</a> : null}
        {status !== "anonymous" && hasFailed ? <Button variant="primary" onClick={() => { void props.home.reload(); }}>Try again</Button> : null}
        <Button onClick={props.onClose}>To the map</Button>
      </div>
    </div>
  );
}

function Contents(props: HomeScreenProps & { readonly view: HomeView; readonly nodeId: string }): ReactElement {
  const { view, units, moves, home } = props;
  const color = units[0]?.color ?? NO_COLOR;
  return (
    <main>
      <HomeScene hasBefore={view.sinceMin !== undefined} buildings={view.buildings} units={units} color={color} moves={moves}>
        <Sky view={view} awayMs={home.awayMs} name={units.length > 0 ? nodeName(props.nodeId, units) : "Your home"} color={color} onClose={props.onClose} />
      </HomeScene>
      <div className="mx-auto flex max-w-[1200px] flex-wrap gap-x-16 gap-y-10 px-10 pt-9 pb-14 phone:gap-9 phone:px-5 phone:pt-7 phone:pb-[calc(36px+env(safe-area-inset-bottom))]">
        <Stories view={view} units={props.everybody} moves={moves} />
        <div className="flex min-w-0 flex-[1_1_340px] flex-col gap-8 phone:basis-[300px]">
          <Told told={view.told} />
          <StillOpen open={view.open} epochMin={view.epochMin} moves={moves} />
          <SayMore units={units} onTell={props.onTell} onSent={() => { void home.reload(); }} />
        </div>
      </div>
    </main>
  );
}

export function HomeScreen(props: HomeScreenProps): ReactElement {
  const { session, home } = props;
  return (
    <Screen title="Your home" fallbackFocus="[data-home]" onClose={props.onClose}>
      {session.status === "ready" && home.view ? <Contents {...props} view={home.view} nodeId={session.node.nodeId} /> : <NoHome {...props} />}
    </Screen>
  );
}
