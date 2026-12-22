/** Optional web deploy: the same deploy the agent performs with `deploy_chassis`. */

import { useState, type ReactElement } from "react";
import { deployErrorText, postSponsorDeploy, type SponsorSession } from "../sponsor-client.js";
import { type Names, searchSettlements, type Settlement } from "../place-names.js";
import type { LoadoutId, SponsorNodeView } from "../types.js";
import { LAND_NEAR_OTHERS, type LandingChoice } from "./landing.js";
import { RETURN_TO_FORM } from "./use-ui.js";
import { type Draft, FIRST_DRAFT, whatIsMissing } from "../draft.js";

const LOADOUTS: readonly { id: LoadoutId; label: string; desc: string }[] = [
  { id: "BUILDER", label: "Builder", desc: "Builds and repairs faster. Carries 150 kg." },
  { id: "SURVEYOR", label: "Surveyor", desc: "Sees farther and gets storm warnings. Carries 110 kg." },
  { id: "EXTRACTOR", label: "Extractor", desc: "Digs and salvages faster. Carries 150 kg." },
  { id: "HAULER", label: "Hauler", desc: "Carries 320 kg, for long supply runs." },
];

const MAX_CALLSIGN = 24;

function LoadoutPicker(props: { readonly value: LoadoutId; readonly onChange: (l: LoadoutId) => void }): ReactElement {
  return (
    <div className="field">
      <span className="field-label">Kind of robot</span>
      <div className="chip-row">{LOADOUTS.map((l) => <button key={l.id} type="button" className={props.value === l.id ? "btn btn-active" : "btn"} aria-pressed={props.value === l.id} onClick={() => props.onChange(l.id)}>{l.label}</button>)}</div>
      <span className="muted">{LOADOUTS.find((l) => l.id === props.value)?.desc}</span>
    </div>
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
    <div className="field">
      <label className="field-label" htmlFor="deploy-place">Where to land</label>
      <div className="chip-row">
        <button type="button" className={landing.at ? "btn" : "btn btn-active"} aria-pressed={!landing.at} onClick={() => { choose(LAND_NEAR_OTHERS); }}>Near other robots</button>
        <button type="button" className={landing.at ? "btn btn-active" : "btn"} aria-pressed={landing.at !== null} onClick={props.onPickOnGlobe}>{landing.at ? landing.label : "Pick on the globe"}</button>
      </div>
      <input id="deploy-place" className="input" type="search" autoComplete="off" placeholder="Or type a city, such as Nairobi" value={query} onChange={(e) => { setQuery(e.target.value); }} onKeyDown={(e) => { const [first] = found; if (e.key === "Enter" && first) { e.preventDefault(); take(first); } }} />
      {found.map((s) => <button key={`${s.name}${String(s.lat)}`} type="button" className="list-row" onClick={() => { take(s); }}><strong>{s.name}</strong><span className="muted">{s.region}</span></button>)}
      {query.trim().length >= 2 && found.length === 0 ? <span className="sev-warn">No city by that name on the last maps. Try its English name, or pick the spot on the globe.</span> : null}
    </div>
  );
}

function OrderField(props: { readonly id: string; readonly label: string; readonly hint: string; readonly value: string; readonly onChange: (text: string) => void }): ReactElement {
  return (
    <div className="field">
      <label className="field-label" htmlFor={props.id}>{props.label}</label>
      <textarea id={props.id} className="input" rows={2} maxLength={200} value={props.value} onChange={(e) => props.onChange(e.target.value)} />
      <span className="muted">{props.hint}</span>
    </div>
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

function ChassisForm(props: { readonly onDeployed: (landed: Landed) => void } & LandingProps): ReactElement {
  const [draft, setDraft] = useState<Draft>(FIRST_DRAFT);
  const [query, setQuery] = useState("");
  const { launching, error, launch } = useLaunch(props.landing, props.onDeployed);
  const change = (patch: Partial<Draft>): void => { setDraft((before) => ({ ...before, ...patch })); };
  const missing = whatIsMissing(draft, query);
  return (
    <>
      <LoadoutPicker value={draft.loadout} onChange={(loadout) => { change({ loadout }); }} />
      <LandingPicker {...props} query={query} setQuery={setQuery} />
      <div className="field">
        <label className="field-label" htmlFor="deploy-callsign">Name</label>
        <input id="deploy-callsign" className="input" maxLength={MAX_CALLSIGN} placeholder="Such as AURORA-05. Left empty, it gets one." value={draft.callsign} onChange={(e) => { change({ callsign: e.target.value }); }} />
        {draft.callsign.length >= MAX_CALLSIGN ? <span className="sev-warn">{MAX_CALLSIGN} characters at most.</span> : null}
      </div>
      <OrderField id="deploy-r1" label="Mission" hint="What it should work towards. Your agent decides how." value={draft.mission} onChange={(mission) => { change({ mission }); }} />
      <OrderField id="deploy-r0" label="Rule it must never break" hint="Mission and rule stay with the robot. Later you can send it orders." value={draft.rule} onChange={(rule) => { change({ rule }); }} />
      {error ? <div className="pill pill-warn" role="alert">{error}</div> : null}
      <button type="button" className="btn btn-primary btn-wide" disabled={launching || missing !== null} onClick={() => void launch(draft)}>{launching ? "Sending the pod…" : missing ?? "Send the pod down"}</button>
    </>
  );
}

function FullNode(props: { readonly node: SponsorNodeView }): ReactElement {
  return <p className="muted">All {props.node.maxUnits} of your robots are down there. A place opens when one of them is lost.</p>;
}

function SignedOut(): ReactElement {
  return (
    <>
      <p className="muted" style={{ margin: "0 0 10px" }}>Sign in to land a robot anywhere on Earth. Your agent can also do this itself once it is connected.</p>
      <a className="btn btn-primary btn-wide" href={`/auth/login?return_to=${encodeURIComponent(RETURN_TO_FORM)}`}>Sign in</a>
    </>
  );
}

export function DeployForm(props: { readonly session: SponsorSession; readonly onDeployed: (landed: Landed) => void } & LandingProps): ReactElement {
  const { session, ...form } = props;
  const node = session.status === "ready" ? session.node : null;
  return (
    <div className="card">
      {node ? <div className="row-between" style={{ marginBottom: 8 }}><h4 style={{ margin: 0 }}>Your robots</h4><span className="pill">{node.units.length} of {node.maxUnits} sent</span></div> : null}
      {node ? node.units.length >= node.maxUnits ? <FullNode node={node} /> : <ChassisForm {...form} /> : null}
      {session.status === "anonymous" ? <SignedOut /> : null}
      {session.status === "loading" ? <div className="muted">Checking your sign-in…</div> : null}
      {session.status === "unavailable" ? <div className="muted">The world cannot be reached right now.</div> : null}
    </div>
  );
}
