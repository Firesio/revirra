/** Optional web deploy: the same deploy the agent performs with `deploy_chassis`. */

import { useState, type ReactElement } from "react";
import { Button, buttonClass } from "../../ui/button.tsx";
import { Card, CardTitle, Chips, LIST_ROW, MUTED, Pill } from "../../ui/card.tsx";
import { cn } from "../../ui/cn.ts";
import { Field, FIELD_LABEL, Input, Textarea } from "../../ui/field.tsx";
import { deployErrorText, postSponsorDeploy, type SponsorSession } from "../sponsor-client.js";
import { type Names, searchSettlements, type Settlement } from "../place-names.js";
import type { LoadoutId, SponsorNodeView } from "../types.js";
import { LAND_NEAR_OTHERS, type LandingChoice } from "./landing.js";
import { RETURN_TO_FORM } from "./use-ui.js";
import { type Draft, FIRST_DRAFT, MISSION_IDEAS, whatIsMissing } from "../draft.js";

const LOADOUTS: readonly { id: LoadoutId; label: string; desc: string }[] = [
  { id: "BUILDER", label: "Builder", desc: "Builds and repairs faster. Carries 150 kg." },
  { id: "SURVEYOR", label: "Surveyor", desc: "Sees farther and gets storm warnings. Carries 110 kg." },
  { id: "EXTRACTOR", label: "Extractor", desc: "Digs and salvages faster. Carries 150 kg." },
  { id: "HAULER", label: "Hauler", desc: "Carries 320 kg, for long supply runs." },
];

const MAX_CALLSIGN = 24;

function LoadoutPicker(props: { readonly value: LoadoutId; readonly onChange: (l: LoadoutId) => void }): ReactElement {
  return (
    <Field role="group" aria-labelledby="deploy-loadout">
      <span id="deploy-loadout" className={FIELD_LABEL}>Kind of robot</span>
      <Chips>{LOADOUTS.map((l) => <Button key={l.id} variant={props.value === l.id ? "active" : "default"} aria-pressed={props.value === l.id} onClick={() => props.onChange(l.id)}>{l.label}</Button>)}</Chips>
      <span className={MUTED}>{LOADOUTS.find((l) => l.id === props.value)?.desc}</span>
    </Field>
  );
}

export interface LandingProps {
  readonly names: Names;
  readonly landing: LandingChoice;
  readonly onLanding: (choice: LandingChoice) => void;
  /** Hides the dialog and lets the viewer tap the globe. */
  readonly onPickOnGlobe: () => void;
}

interface PlaceQuery {
  readonly query: string;
  readonly setQuery: (query: string) => void;
}

function LandingPicker(props: LandingProps & PlaceQuery): ReactElement {
  const { landing, onLanding, query, setQuery } = props;
  const found = searchSettlements(props.names, query);
  const choose = (choice: LandingChoice): void => { setQuery(""); onLanding(choice); };
  const take = (s: Settlement): void => { choose({ at: { lat: s.lat, lon: s.lon }, label: `${s.name}, ${s.region}` }); };
  return (
    <Field>
      <label className={FIELD_LABEL} htmlFor="deploy-place">Where to land</label>
      <Chips>
        <Button variant={landing.at ? "default" : "active"} aria-pressed={!landing.at} onClick={() => { choose(LAND_NEAR_OTHERS); }}>Near other robots</Button>
        <Button variant={landing.at ? "active" : "default"} aria-pressed={landing.at !== null} onClick={props.onPickOnGlobe}>{landing.at ? landing.label : "Pick on the globe"}</Button>
      </Chips>
      <Input id="deploy-place" type="search" autoComplete="off" placeholder="Or type a city, such as Nairobi" value={query} onChange={(e) => { setQuery(e.target.value); }} onKeyDown={(e) => { const [first] = found; if (e.key === "Enter" && first) { e.preventDefault(); take(first); } }} />
      {found.map((s) => <button key={`${s.name}${String(s.lat)}`} type="button" className={LIST_ROW} onClick={() => { take(s); }}><strong>{s.name}</strong><span className={MUTED}>{s.region}</span></button>)}
      {query.trim().length >= 2 && found.length === 0 ? <span className="text-warn" role="status">No city by that name on the last maps. Try its English name, or pick the spot on the globe.</span> : null}
    </Field>
  );
}

function OrderField(props: { readonly id: string; readonly label: string; readonly hint: string; readonly value: string; readonly onChange: (text: string) => void }): ReactElement {
  return (
    <Field>
      <label className={FIELD_LABEL} htmlFor={props.id}>{props.label}</label>
      <Textarea id={props.id} rows={2} maxLength={200} value={props.value} onChange={(e) => props.onChange(e.target.value)} />
      <span className={MUTED}>{props.hint}</span>
    </Field>
  );
}

/** What it should care about, picked from a few or written by hand. */
function MissionField(props: { readonly value: string; readonly onChange: (text: string) => void }): ReactElement {
  const picked = MISSION_IDEAS.find((idea) => idea.text === props.value);
  return (
    <Field>
      <label className={FIELD_LABEL} htmlFor="deploy-r1">What should it live for?</label>
      <Chips>{MISSION_IDEAS.map((idea) => <Button key={idea.id} variant={picked === idea ? "active" : "default"} aria-pressed={picked === idea} onClick={() => { props.onChange(idea.text); }}>{idea.title}</Button>)}</Chips>
      <Textarea id="deploy-r1" rows={3} maxLength={200} placeholder="Pick one and change it, or write your own." value={props.value} onChange={(e) => { props.onChange(e.target.value); }} />
      <span className={MUTED}>This is its mission, in your words. Your agent reads it again and again, and decides itself what follows from it.</span>
    </Field>
  );
}

export interface Landed {
  readonly unitId: string;
  readonly callsign: string;
  readonly place: string;
}

function useLaunch(landing: LandingChoice, onDeployed: (landed: Landed) => void) {
  const [launching, setLaunching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const launch = async (draft: Draft): Promise<void> => {
    setLaunching(true); setError(null);
    const res = await postSponsorDeploy({ loadout: draft.loadout, safety_rule: draft.rule.trim(), mission: draft.mission.trim(), callsign: draft.callsign.trim() || undefined, landing: landing.at ?? undefined });
    setLaunching(false);
    if (res.ok) onDeployed({ unitId: String(res.data["unit_id"]), callsign: String(res.data["callsign"]), place: String(res.data["place"]) });
    else setError(deployErrorText(res));
  };
  return { launching, error, launch };
}

/** Held by the dialog, which stays while it is out of sight for a pick on the globe. */
export function useDraft() {
  const [draft, setDraft] = useState<Draft>(FIRST_DRAFT);
  const [query, setQuery] = useState("");
  const change = (patch: Partial<Draft>): void => { setDraft((before) => ({ ...before, ...patch })); };
  return { draft, change, query, setQuery };
}

type FormProps = LandingProps & { readonly form: ReturnType<typeof useDraft>; readonly onDeployed: (landed: Landed) => void };

function ChassisForm(props: FormProps): ReactElement {
  const { draft, change, query, setQuery } = props.form;
  const { launching, error, launch } = useLaunch(props.landing, props.onDeployed);
  const missing = whatIsMissing(draft, query);
  return (
    <>
      <MissionField value={draft.mission} onChange={(mission) => { change({ mission }); }} />
      <LoadoutPicker value={draft.loadout} onChange={(loadout) => { change({ loadout }); }} />
      <LandingPicker {...props} query={query} setQuery={setQuery} />
      <Field>
        <label className={FIELD_LABEL} htmlFor="deploy-callsign">Name</label>
        <Input id="deploy-callsign" maxLength={MAX_CALLSIGN} placeholder="Such as AURORA-05. Left empty, it gets one." value={draft.callsign} onChange={(e) => { change({ callsign: e.target.value }); }} />
        {draft.callsign.length >= MAX_CALLSIGN ? <span className="text-warn">{MAX_CALLSIGN} characters at most.</span> : null}
      </Field>
      <OrderField id="deploy-r0" label="Rule it must never break" hint="Mission and rule stay with the robot. Later you can talk to it." value={draft.rule} onChange={(rule) => { change({ rule }); }} />
      {error ? <Pill tone="warn" role="alert">{error}</Pill> : null}
      <Button variant="primary" className="w-full whitespace-normal!" disabled={launching || missing !== null} onClick={() => void launch(draft)}>{launching ? "Sending the pod…" : missing ?? "Send the pod down"}</Button>
    </>
  );
}

function FullNode(props: { readonly node: SponsorNodeView }): ReactElement {
  return <p className={MUTED}>All {props.node.maxUnits} of your robots are down there. A place opens when one of them is lost.</p>;
}

function SignedOut(): ReactElement {
  return (
    <>
      <p className={cn(MUTED, "mb-2.5")}>Sign in to land a robot anywhere on Earth. Your agent can also do this itself once it is connected.</p>
      <a className={buttonClass("primary", "default", "w-full")} href={`/auth/login?return_to=${encodeURIComponent(RETURN_TO_FORM)}`}>Sign in</a>
    </>
  );
}

export function DeployForm(props: { readonly session: SponsorSession } & FormProps): ReactElement {
  const { session, ...form } = props;
  const node = session.status === "ready" ? session.node : null;
  return (
    <Card>
      {node ? <div className="mb-2 flex items-center justify-between gap-2"><CardTitle className="">Your robots</CardTitle><Pill>{node.units.length} of {node.maxUnits} sent</Pill></div> : null}
      {node ? node.units.length >= node.maxUnits ? <FullNode node={node} /> : <ChassisForm {...form} /> : null}
      {session.status === "anonymous" ? <SignedOut /> : null}
      {session.status === "loading" ? <div className={MUTED}>Checking your sign-in…</div> : null}
      {session.status === "unavailable" ? <div className={MUTED}>The world cannot be reached right now.</div> : null}
    </Card>
  );
}
