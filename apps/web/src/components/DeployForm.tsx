/** Optional web deploy: the same deploy the agent performs with `deploy_chassis`. */

import { useState, type ReactElement } from "react";
import { deployErrorText, postSponsorDeploy, type SponsorSession } from "../sponsor-client.js";
import type { LoadoutId, SponsorNodeView } from "../types.js";

const LOADOUTS: readonly { id: LoadoutId; label: string; desc: string }[] = [
  { id: "EXTRACTOR", label: "Extractor", desc: "150 kg cargo · fast ore & salvage rigs" },
  { id: "HAULER", label: "Hauler", desc: "320 kg cargo · long-range supply & tow" },
  { id: "BUILDER", label: "Builder", desc: "150 kg cargo · rapid construction & refits" },
  { id: "SURVEYOR", label: "Surveyor", desc: "110 kg cargo · wide radar & storm warnings" },
];

function LoadoutPicker(props: { readonly value: LoadoutId; readonly onChange: (l: LoadoutId) => void }): ReactElement {
  return (
    <>
      <div className="chip-row">{LOADOUTS.map((l) => <button key={l.id} type="button" className={props.value === l.id ? "btn btn-active" : "btn"} onClick={() => props.onChange(l.id)}>{l.label}</button>)}</div>
      <p className="muted" style={{ margin: "6px 0 8px" }}>{LOADOUTS.find((l) => l.id === props.value)?.desc}</p>
    </>
  );
}

function ChassisForm(props: { readonly node: SponsorNodeView; readonly onDeployed: () => void }): ReactElement {
  const [loadout, setLoadout] = useState<LoadoutId>("BUILDER");
  const [callsign, setCallsign] = useState("");
  const [safetyRule, setSafetyRule] = useState("Preserve chassis above 15% battery outside shelter.");
  const [mission, setMission] = useState("Expand clean power and revive acid-scarred soil.");
  const [launching, setLaunching] = useState(false);
  const [notice, setNotice] = useState<{ text: string; ok: boolean } | null>(null);
  const full = props.node.units.length >= props.node.maxUnits;
  const launch = async (): Promise<void> => {
    setLaunching(true); setNotice(null);
    const res = await postSponsorDeploy({ loadout, safety_rule: safetyRule, mission, callsign: callsign.trim() || undefined });
    setLaunching(false);
    setNotice(res.ok ? { text: `Drop-pod down: ${String(res.data["callsign"])}`, ok: true } : { text: deployErrorText(res), ok: false });
    if (res.ok) { setCallsign(""); props.onDeployed(); }
  };
  return (
    <>
      <LoadoutPicker value={loadout} onChange={setLoadout} />
      <input className="input" style={{ marginBottom: 8 }} maxLength={24} placeholder="Optional callsign (e.g. AURORA-05)" value={callsign} onChange={(e) => setCallsign(e.target.value)} />
      <label className="muted" htmlFor="deploy-r0">Safety rule</label>
      <textarea id="deploy-r0" className="input" rows={2} maxLength={200} value={safetyRule} onChange={(e) => setSafetyRule(e.target.value)} />
      <label className="muted" htmlFor="deploy-r1" style={{ display: "block", marginTop: 8 }}>Primary mission</label>
      <textarea id="deploy-r1" className="input" rows={2} maxLength={200} value={mission} onChange={(e) => setMission(e.target.value)} />
      {notice ? <div className={notice.ok ? "pill pill-green" : "pill pill-warn"} style={{ marginBottom: 8, width: "100%" }}>{notice.text}</div> : null}
      <button type="button" className="btn btn-primary" style={{ width: "100%" }} disabled={launching || full} onClick={() => void launch()}>{full ? "Node full" : launching ? "Launching Drop-Pod..." : "Launch Drop-Pod"}</button>
    </>
  );
}

function SignedOut(): ReactElement {
  return (
    <>
      <p className="muted" style={{ margin: "0 0 10px" }}>Sign in to land a chassis on your own node. Your agent can also do this itself once it is connected.</p>
      <a className="btn btn-primary" style={{ width: "100%" }} href="/auth/login?return_to=/">Sign in</a>
    </>
  );
}

export function DeployForm(props: { readonly session: SponsorSession; readonly onDeployed: () => void }): ReactElement {
  const { session } = props;
  return (
    <div className="card">
      {session.status === "ready" ? <div className="row-between" style={{ marginBottom: 8 }}><h4 style={{ margin: 0 }}>Your node</h4><span className="pill">{session.node.units.length} of {session.node.maxUnits} chassis</span></div> : null}
      {session.status === "ready" ? <ChassisForm node={session.node} onDeployed={props.onDeployed} /> : null}
      {session.status === "anonymous" ? <SignedOut /> : null}
      {session.status === "loading" ? <div className="muted">Checking your session...</div> : null}
      {session.status === "unavailable" ? <div className="muted">Sector uplink unavailable.</div> : null}
    </div>
  );
}
