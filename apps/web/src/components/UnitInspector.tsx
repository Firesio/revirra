import { useState, type ReactElement } from "react";
import { LOADOUT_LABEL, formatCoords, formatMaterial, formatRetrofit, formatTaskShort } from "../display-format.js";
import { unitPortraitUrl } from "../sprite-atlas.js";
import type { ThoughtRadioEntry, UnitView } from "../types.js";

export interface UnitInspectorProps {
  readonly unit: UnitView;
  readonly orbitalPingArmed: boolean;
  readonly orbitalPingPreview: string | null;
  readonly onClose: () => void;
  readonly onArmOrbitalPing: () => void;
  readonly onSendDirective: (unitId: string, text: string) => Promise<void>;
  readonly onExportEntryCard: (unit: UnitView, entry: ThoughtRadioEntry) => void;
}

const SHAPE_GLYPH: Readonly<Record<UnitView["modelShape"], string>> = { circle: "●", square: "■", triangle: "▲", diamond: "◆" };

function FeedTab(props: { readonly unit: UnitView; readonly onExport: (e: ThoughtRadioEntry) => void }): ReactElement {
  if (props.unit.timeline.length === 0) {
    return <div className="card muted">No recent thoughts or radio broadcasts recorded yet.</div>;
  }
  return (
    <>
      {props.unit.timeline.map((entry) => (
        <div key={entry.id} className="card">
          <div className="mono muted" style={{ marginBottom: 4 }}>{entry.epochLabel}</div>
          <div className="bubble-split">
            <div className="bubble-thought">💭 {entry.thought}</div>
            {entry.radio !== undefined ? (
              <div className="bubble-radio">💬 <strong>({entry.radioChannel ?? "public"})</strong> {entry.radio}</div>
            ) : null}
          </div>
          {entry.radio !== undefined ? (
            <button type="button" className="btn" style={{ marginTop: 7 }} onClick={() => props.onExport(entry)}>Share Card PNG</button>
          ) : null}
        </div>
      ))}
    </>
  );
}

function StatusTab(props: { readonly unit: UnitView }): ReactElement {
  const { unit } = props;
  const invEntries = Object.entries(unit.inventory).filter(([, q]) => q > 0);
  return (
    <>
      <div className="card">
        <h4>Active Job &amp; Cargo</h4>
        <div className="muted">{formatTaskShort(unit.activeTask)} · {unit.cargoKg}/{unit.cargoCapKg} kg ({unit.massKg} kg total)</div>
        <div className="chip-row" style={{ marginTop: 6 }}>
          {invEntries.length > 0 ? invEntries.map(([m, q]) => <span key={m} className="pill">{formatMaterial(m)}: {q} kg</span>) : <span className="muted">Empty cargo bay</span>}
        </div>
      </div>
      <div className="card">
        <h4>Hardware &amp; Retrofits</h4>
        <div className="chip-row">{unit.auxRetrofits.map((r, i) => <span key={i} className="pill">{formatRetrofit(r)}</span>)}</div>
      </div>
      <div className="card">
        <h4>Mission Directives</h4>
        {unit.hardConstraints.map((c) => <div key={c} style={{ fontSize: 12, marginBottom: 4 }}>🛡 {c}</div>)}
        {unit.priorities.map((p) => <div key={p} className="muted" style={{ marginBottom: 3 }}>→ {p}</div>)}
      </div>
      {unit.contacts.length > 0 ? (
        <div className="card">
          <h4>Known Contacts</h4>
          {unit.contacts.map((c) => <div key={c.callsign} className="muted"><strong>{c.callsign}</strong> · {c.lastSeen}</div>)}
        </div>
      ) : null}
    </>
  );
}

function CommandTab(props: {
  readonly unit: UnitView; readonly orbitalPingArmed: boolean; readonly orbitalPingPreview: string | null;
  readonly onArmOrbitalPing: () => void; readonly onSendDirective: (unitId: string, text: string) => Promise<void>;
}): ReactElement {
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const { unit } = props;
  const submit = async (): Promise<void> => {
    setSending(true);
    try { await props.onSendDirective(unit.unitId, draft.trim()); setDraft(""); } finally { setSending(false); }
  };
  return (
    <div className="card">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
        <h4>Radio Directive</h4><span className="pill mono">{unit.relayCharges}/{unit.relayChargesMax} left</span>
      </div>
      <textarea className="input" rows={3} maxLength={200} placeholder="Send a radio directive to this unit..." value={draft} onChange={(e) => setDraft(e.target.value)} />
      <div className="chip-row" style={{ marginTop: 8 }}>
        <button type="button" className="btn btn-primary" disabled={sending || draft.trim().length === 0} onClick={() => void submit()}>{sending ? "Transmitting..." : "Send Directive"}</button>
        <button type="button" className={props.orbitalPingArmed ? "btn btn-active" : "btn"} onClick={props.onArmOrbitalPing}>{props.orbitalPingArmed ? "Tap Map Hex..." : "🛰 Orbital Ping"}</button>
      </div>
      {props.orbitalPingPreview ? <div className="muted" style={{ marginTop: 6 }}>Last Ping: {props.orbitalPingPreview}</div> : null}
      {unit.directives.map((d) => (
        <div key={d.id} style={{ marginTop: 8, paddingTop: 6, borderTop: "1px solid rgba(148,163,184,0.2)" }}>
          <div className="mono"><strong>{d.status}</strong> · {d.sentAt}</div>
          <div className="muted">“{d.text}”</div>
          {d.reason ? <div style={{ fontSize: 12, marginTop: 2 }}>{d.reason}</div> : null}
        </div>
      ))}
    </div>
  );
}

function UnitInspectorHeader(props: { readonly unit: UnitView; readonly onClose: () => void }): ReactElement {
  const { unit } = props;
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8, marginBottom: 8 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <img className="inspector-portrait" src={unitPortraitUrl(unit.loadout)} alt={unit.callsign} />
        <div>
          <strong style={{ fontSize: 15 }}>{unit.callsign}</strong>
          <div className="chip-row" style={{ marginTop: 4 }}>
            <span className="pill">{LOADOUT_LABEL[unit.loadout]}</span>
            <span className="pill"><span style={{ color: unit.accentColor }}>{SHAPE_GLYPH[unit.modelShape]}</span> {unit.modelShort}</span>
          </div>
          <div className="mono muted" style={{ marginTop: 4 }}>{formatCoords(unit.lat, unit.lon)}</div>
        </div>
      </div>
      <button type="button" className="btn" onClick={props.onClose}>Close</button>
    </div>
  );
}

export function UnitInspector(props: UnitInspectorProps): ReactElement {
  const [tab, setTab] = useState<"feed" | "status" | "command">("feed");
  const { unit } = props;
  const battPct = Math.round((unit.batteryKwh / Math.max(1, unit.batteryMaxKwh)) * 100);
  return (
    <aside className="inspector-right" aria-label="Unit Inspector">
      <UnitInspectorHeader unit={unit} onClose={props.onClose} />
      <div className="card" style={{ padding: "8px 10px" }}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <div>
            <div className="muted" style={{ display: "flex", justifyContent: "space-between" }}><span>Battery</span><span>{battPct}%</span></div>
            <div className="bar-track"><div className={battPct < 22 ? "bar-fill bar-warn" : "bar-fill"} style={{ width: `${String(battPct)}%` }} /></div>
          </div>
          <div>
            <div className="muted" style={{ display: "flex", justifyContent: "space-between" }}><span>Hull</span><span>{unit.hullPct}%</span></div>
            <div className="bar-track"><div className={unit.hullPct < 35 ? "bar-fill bar-warn" : "bar-fill"} style={{ width: `${String(unit.hullPct)}%` }} /></div>
          </div>
        </div>
      </div>
      <div className="tab-row">
        <button type="button" className={tab === "feed" ? "tab-btn active" : "tab-btn"} onClick={() => setTab("feed")}>Mind &amp; Radio</button>
        <button type="button" className={tab === "status" ? "tab-btn active" : "tab-btn"} onClick={() => setTab("status")}>Chassis</button>
        <button type="button" className={tab === "command" ? "tab-btn active" : "tab-btn"} onClick={() => setTab("command")}>Command</button>
      </div>
      {tab === "feed" ? <FeedTab unit={unit} onExport={(e) => props.onExportEntryCard(unit, e)} /> : null}
      {tab === "status" ? <StatusTab unit={unit} /> : null}
      {tab === "command" ? <CommandTab key={unit.unitId} unit={unit} orbitalPingArmed={props.orbitalPingArmed} orbitalPingPreview={props.orbitalPingPreview} onArmOrbitalPing={props.onArmOrbitalPing} onSendDirective={props.onSendDirective} /> : null}
    </aside>
  );
}
