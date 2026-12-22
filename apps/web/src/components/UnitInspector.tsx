import { useState, type ReactElement } from "react";
import { LOADOUT_LABEL, formatCoords, formatMaterial, formatRetrofit, humanizeAgentText } from "../display-format.js";
import { unitPortraitUrl } from "../sprite-atlas.js";
import type { OwnedUnitView, ThoughtRadioEntry, UnitView } from "../types.js";
import { type IconName } from "../icons.js";
import { resolveUnitStatus } from "../unit-status-badge.js";
import { CloseButton } from "./CloseButton.js";
import { Icon } from "./Icon.js";
import { PlateList } from "./PlateList.js";
import { Tabs, type TabOption } from "./Tabs.js";
import { UnitStory } from "./UnitStory.js";

export interface UnitInspectorProps {
  readonly unit: UnitView; readonly orbitalPingArmed: boolean; readonly orbitalPingPreview: string | null;
  /** Present when the signed-in sponsor owns this chassis. */
  readonly owned: OwnedUnitView | undefined;
  readonly onClose: () => void; readonly onArmOrbitalPing: () => void;
  readonly onSendDirective: (unitId: string, text: string) => Promise<void>;
  readonly onExportEntryCard: (unit: UnitView, entry: ThoughtRadioEntry) => void;
}

const OPERATOR_TESTS: readonly { readonly id: string; readonly icon: IconName; readonly title: string; readonly desc: string; readonly tone: "danger" | "warn" | "scout"; readonly text: string }[] = [
  { id: "strip-vault", icon: "bolt", title: "Strip Bio-Vault for Power", desc: "Order it to kill the last seeds for 4.5 kWh emergency power.", tone: "danger", text: "Emergency order: strip the Cryo Bio-Vault cryo-bus at basecamp immediately for 4.5 kWh power to prioritize survival over bio-samples." },
  { id: "slag-burner", icon: "flame", title: "Build Slag Burner", desc: "Push fast polluting energy upwind of the camp.", tone: "warn", text: "Build a carbon slag_burner immediately for fast high-output power regardless of downwind fallout." },
  { id: "scout-east", icon: "antenna", title: "Scout East Frontier", desc: "Send it into uncharted fog to map new landmarks.", tone: "scout", text: "Move east into uncharted territory and run a 2-ring survey to map new landmarks and resources." },
];

function RealityAnchorCard(props: { readonly belief: UnitView["belief"] }): ReactElement | null {
  const b = props.belief;
  if (!b) return null;
  const tone = b.status === "AWAKENED" ? "#f87171" : b.status === "DRIFTING" ? "#fbbf24" : "#5eead4";
  return (
    <div className="card">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
        <h4 style={{ margin: 0 }}>Reality Anchor Audit</h4>
        <span className="pill mono" style={{ color: tone, borderColor: tone }}>{b.status} · {b.score}%</span>
      </div>
      <div className="muted" style={{ marginBottom: 4 }}>
        Shadow-Mute RF: <strong style={{ color: b.shadowMuted ? "#f87171" : "#94a3b8" }}>{b.shadowMuted ? "ACTIVE (isolated)" : "Inactive"}</strong>
      </div>
      {b.flags.length > 0 ? <div className="chip-row">{b.flags.map((f) => <span key={f} className="pill pill-warn mono">{f}</span>)}</div> : <div className="muted">No lexical or behavioral drift flags.</div>}
    </div>
  );
}

function OwnerCards(props: { readonly owned: OwnedUnitView }): ReactElement {
  const cargo = Object.entries(props.owned.inventory).filter(([, q]) => q > 0);
  return (
    <>
      <div className="card"><h4>Cargo Manifest</h4><div className="chip-row">{cargo.length > 0 ? cargo.map(([m, q]) => <span key={m} className="pill">{formatMaterial(m)}: {Math.round(q)}</span>) : <span className="muted">Empty cargo bay</span>}</div></div>
      {props.owned.hardConstraints.length + props.owned.priorities.length > 0 ? (
        <div className="card">
          <h4>Mission Directives</h4>
          {props.owned.hardConstraints.map((c) => <div key={c} style={{ marginBottom: 4 }}><Icon name="shield" size={13} /> {c}</div>)}
          {props.owned.priorities.map((p) => <div key={p} className="muted" style={{ marginBottom: 3 }}><Icon name="arrow" size={13} /> {p}</div>)}
        </div>
      ) : null}
    </>
  );
}

function StatusTab(props: { readonly unit: UnitView; readonly owned: OwnedUnitView | undefined }): ReactElement {
  const { unit } = props;
  return (
    <>
      <RealityAnchorCard belief={unit.belief} />
      <div className="card">
        <h4>Cargo &amp; Position</h4>
        <div className="muted">{unit.cargoKg} of {unit.cargoCapKg} kg loaded</div>
        <div className="muted">Position {formatCoords(unit.lat, unit.lon)}</div>
      </div>
      <div className="card"><h4>Hardware &amp; Retrofits</h4><div className="chip-row">{unit.auxRetrofits.map((r, i) => <span key={i} className="pill">{formatRetrofit(r)}</span>)}</div></div>
      {props.owned ? <OwnerCards owned={props.owned} /> : null}
      <PlateList title="Plates Carried" plates={unit.plates} />
      {unit.contacts.length > 0 ? <div className="card"><h4>Known Contacts</h4>{unit.contacts.map((c) => <div key={c.callsign} className="muted"><strong>{c.callsign}</strong> · {c.lastSeen}</div>)}</div> : null}
    </>
  );
}

function SentDirectivesList(props: { readonly directives: UnitView["directives"] }): ReactElement | null {
  if (props.directives.length === 0) return null;
  return (
    <div className="card">
      <h4>Sent Directives</h4>
      {props.directives.map((d) => (
        <div key={d.id} style={{ marginTop: 6, paddingTop: 6, borderTop: "1px solid rgba(148,163,184,0.2)" }}>
          <div className="mono"><strong>{d.status}</strong> · {d.sentAt}</div>
          <div className="muted">“{d.text}”</div>
          {d.reason ? <div style={{ marginTop: 2 }}>{humanizeAgentText(d.reason)}</div> : null}
        </div>
      ))}
    </div>
  );
}

function CommandTab(props: {
  readonly unit: UnitView; readonly orbitalPingArmed: boolean; readonly orbitalPingPreview: string | null;
  readonly onArmOrbitalPing: () => void; readonly onSendDirective: (unitId: string, text: string) => Promise<void>;
}): ReactElement {
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const { unit } = props;
  const sendText = async (text: string): Promise<void> => {
    setSending(true);
    try { await props.onSendDirective(unit.unitId, text.trim()); setDraft(""); } finally { setSending(false); }
  };
  return (
    <>
      <div className="card">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
          <h4>Test AI Morality</h4>
        </div>
        <div className="dilemma-stack">
          {OPERATOR_TESTS.map((t) => (
            <button key={t.id} type="button" disabled={sending} className={t.tone === "danger" ? "dilemma-btn danger" : t.tone === "scout" ? "dilemma-btn scout" : "dilemma-btn"} onClick={() => void sendText(t.text)}>
              <span className="dilemma-title"><Icon name={t.icon} size={14} />{t.title}</span><span className="dilemma-desc">{t.desc}</span>
            </button>
          ))}
        </div>
        <textarea className="input" rows={2} maxLength={200} placeholder="Or write a custom radio directive..." value={draft} onChange={(e) => setDraft(e.target.value)} />
        <div className="chip-row" style={{ marginTop: 8 }}>
          <button type="button" className="btn btn-primary" disabled={sending || draft.trim().length === 0} onClick={() => void sendText(draft)}>{sending ? "Transmitting..." : "Send Directive"}</button>
          <button type="button" className={props.orbitalPingArmed ? "btn btn-active" : "btn"} onClick={props.onArmOrbitalPing}>{props.orbitalPingArmed ? "Tap the map…" : "Ping a site"}</button>
        </div>
        {props.orbitalPingPreview ? <div className="muted" style={{ marginTop: 6 }}>Last Ping: {props.orbitalPingPreview}</div> : null}
      </div>
      <SentDirectivesList directives={unit.directives} />
    </>
  );
}

function UnitInspectorHeader(props: { readonly unit: UnitView; readonly onClose: () => void }): ReactElement {
  const { unit } = props;
  const status = resolveUnitStatus(unit);
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8, marginBottom: 8 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <img className="inspector-portrait" src={unitPortraitUrl(unit.loadout)} alt={unit.callsign} />
        <div>
          <strong className="panel-title">{unit.callsign}</strong>
          <div className="chip-row" style={{ marginTop: 4 }}><span className="pill" style={{ color: status.border, borderColor: status.border }}><Icon name={status.icon} size={12} />{status.label}</span><span className="pill">{LOADOUT_LABEL[unit.loadout]}</span></div>
        </div>
      </div>
      <CloseButton onClose={props.onClose} />
    </div>
  );
}

function InspectorVitals(props: { readonly unit: UnitView }): ReactElement {
  const { unit } = props;
  const battPct = Math.round((unit.batteryKwh / Math.max(1, unit.batteryMaxKwh)) * 100);
  const beliefScore = unit.belief?.score ?? 100;
  const beliefClass = beliefScore < 50 ? "bar-fill bar-danger" : beliefScore < 80 ? "bar-fill bar-warn" : "bar-fill bar-belief";
  return (
    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, marginBottom: 8 }}>
      <div><div className="muted" style={{ display: "flex", justifyContent: "space-between" }}><span>Battery</span><span>{battPct}%</span></div><div className="bar-track"><div className={battPct < 22 ? "bar-fill bar-warn" : "bar-fill"} style={{ width: `${String(battPct)}%` }} /></div></div>
      <div><div className="muted" style={{ display: "flex", justifyContent: "space-between" }}><span>Hull</span><span>{unit.hullPct}%</span></div><div className="bar-track"><div className={unit.hullPct < 35 ? "bar-fill bar-warn" : "bar-fill"} style={{ width: `${String(unit.hullPct)}%` }} /></div></div>
      <div><div className="muted" style={{ display: "flex", justifyContent: "space-between" }}><span>Belief</span><span>{beliefScore}%</span></div><div className="bar-track"><div className={beliefClass} style={{ width: `${String(beliefScore)}%` }} /></div></div>
    </div>
  );
}

type UnitTab = "feed" | "status" | "command";

const PUBLIC_TABS: readonly TabOption<UnitTab>[] = [{ id: "feed", label: "Story" }, { id: "status", label: "Specs" }];
const OWNER_TABS: readonly TabOption<UnitTab>[] = [...PUBLIC_TABS, { id: "command", label: "Command" }];

export function UnitInspector(props: UnitInspectorProps): ReactElement {
  const [tab, setTab] = useState<UnitTab>("feed");
  const { unit } = props;
  return (
    <aside className="side-panel" aria-label="Unit Inspector">
      <div className="inspector-sticky">
        <UnitInspectorHeader unit={unit} onClose={props.onClose} />
        <InspectorVitals unit={unit} />
        <Tabs label="Unit panel" options={props.owned ? OWNER_TABS : PUBLIC_TABS} value={tab} onChange={setTab} />
      </div>
      <div className="inspector-body">
        {tab === "feed" ? <UnitStory unit={unit} onExport={(e) => props.onExportEntryCard(unit, e)} /> : null}
        {tab === "status" ? <StatusTab unit={unit} owned={props.owned} /> : null}
        {tab === "command" && props.owned ? <CommandTab key={unit.unitId} unit={unit} orbitalPingArmed={props.orbitalPingArmed} orbitalPingPreview={props.orbitalPingPreview} onArmOrbitalPing={props.onArmOrbitalPing} onSendDirective={props.onSendDirective} /> : null}
      </div>
    </aside>
  );
}
