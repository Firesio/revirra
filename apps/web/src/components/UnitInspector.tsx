import { useState, type ReactElement } from "react";
import type { ThoughtRadioEntry, UnitView } from "../types.js";

export interface UnitInspectorProps {
  readonly unit: UnitView;
  readonly orbitalPingArmed: boolean;
  readonly orbitalPingPreview: string | null;
  readonly onClose: () => void;
  readonly onArmOrbitalPing: () => void;
  readonly onSendDirective: (unitId: string, text: string) => void;
  readonly onExportEntryCard: (unit: UnitView, entry: ThoughtRadioEntry) => void;
}

const SHAPE_GLYPH: Readonly<Record<UnitView["modelShape"], string>> = {
  circle: "●",
  square: "■",
  triangle: "▲",
  diamond: "◆",
};

function DiagnosticsBlock(props: { readonly unit: UnitView }): ReactElement {
  const { unit } = props;
  const battPct = Math.round((unit.batteryKwh / unit.batteryMaxKwh) * 100);
  const quotaPct = Math.round((unit.quotaTurnsUsed / unit.quotaTurnsCap) * 100);
  return (
    <div className="card">
      <div className="mono muted">
        {unit.lat.toFixed(4)}°N, {Math.abs(unit.lon).toFixed(4)}°W // h3:{unit.h3Index}
      </div>
      <div style={{ marginTop: 6 }}>
        <div className="muted">Battery: {unit.batteryKwh.toFixed(1)}/{unit.batteryMaxKwh} kWh ({battPct}%) · Hull: {unit.hullPct}%</div>
        <div className="bar-track"><div className={battPct < 25 ? "bar-fill bar-warn" : "bar-fill"} style={{ width: `${String(battPct)}%` }} /></div>
      </div>
      <div className="muted" style={{ marginTop: 6 }}>
        Mass: {unit.massKg} kg · Cargo: {unit.cargoKg}/{unit.cargoCapKg} kg · Task: {unit.activeTask}
      </div>
      <div className="muted" style={{ marginTop: 4 }}>
        AUX Retrofits: {unit.auxRetrofits.map((r) => r ?? "EMPTY").join(" / ")}
      </div>
      <div className="muted" style={{ marginTop: 6 }}>
        Daily Orbital Uplink Quota: {unit.quotaTurnsUsed}/{unit.quotaTurnsCap} ({quotaPct}%)
      </div>
      <div className="bar-track"><div className="bar-fill" style={{ width: `${String(quotaPct)}%` }} /></div>
    </div>
  );
}

function TimelineBlock(props: {
  readonly unit: UnitView;
  readonly onExport: (entry: ThoughtRadioEntry) => void;
}): ReactElement {
  return (
    <div className="card">
      <h4>Thought (💭) vs. Radio (💬)</h4>
      {props.unit.timeline.map((entry) => (
        <div key={entry.id} style={{ marginBottom: 10 }}>
          <div className="mono muted">{entry.epochLabel} · {entry.locationLabel}</div>
          <div className="bubble-split">
            <div className="bubble-thought">💭 {entry.thought}</div>
            {entry.radio !== undefined ? (
              <div className="bubble-radio">💬 ({entry.radioChannel ?? "public"}) {entry.radio}</div>
            ) : null}
          </div>
          {entry.radio !== undefined ? (
            <button type="button" className="btn" style={{ marginTop: 5 }} onClick={() => props.onExport(entry)}>
              Say-vs-Think Card PNG
            </button>
          ) : null}
        </div>
      ))}
    </div>
  );
}

function DirectiveHistory(props: { readonly directives: UnitView["directives"] }): ReactElement {
  return (
    <>
      {props.directives.map((d) => (
        <div key={d.id} style={{ marginTop: 8, paddingTop: 6, borderTop: "1px solid rgba(148,163,184,0.2)" }}>
          <div className="mono">{d.sentAt} · <strong>{d.status}</strong></div>
          <div className="muted">“{d.text}”</div>
          <div style={{ fontSize: 12, marginTop: 2 }}>Reason: {d.reason}</div>
        </div>
      ))}
    </>
  );
}

function SponsorConsoleBlock(props: {
  readonly unit: UnitView;
  readonly orbitalPingArmed: boolean;
  readonly orbitalPingPreview: string | null;
  readonly onArmOrbitalPing: () => void;
  readonly onSendDirective: (unitId: string, text: string) => void;
}): ReactElement {
  const [draft, setDraft] = useState("");
  const { unit } = props;
  const submit = (): void => {
    props.onSendDirective(unit.unitId, draft.trim());
    setDraft("");
  };
  return (
    <div className="card">
      <div className="hud-group" style={{ justifyContent: "space-between", marginBottom: 6 }}>
        <h4>Sponsor Command Console</h4>
        <span className="pill mono">{unit.relayCharges}/{unit.relayChargesMax} charges</span>
      </div>
      <textarea className="input" rows={2} maxLength={200} placeholder="Send Rank-2 SPONSOR_DIRECTIVE (<=200 chars, ~24m delay)..." value={draft} onChange={(e) => setDraft(e.target.value)} />
      <div className="hud-group" style={{ marginTop: 6 }}>
        <button type="button" className="btn btn-primary" disabled={draft.trim().length === 0 || unit.relayCharges <= 0} onClick={submit}>
          Transmit Directive
        </button>
        <button type="button" className={props.orbitalPingArmed ? "btn btn-active" : "btn"} onClick={props.onArmOrbitalPing}>
          {props.orbitalPingArmed ? "Targeting Hex (Fog OK)..." : "Orbital Ping"}
        </button>
      </div>
      {props.orbitalPingPreview !== null ? (
        <div className="mono" style={{ marginTop: 6, color: "#fde68a" }}>Last Ping: {props.orbitalPingPreview}</div>
      ) : null}
      <DirectiveHistory directives={unit.directives} />
    </div>
  );
}

export function UnitInspector(props: UnitInspectorProps): ReactElement {
  const { unit } = props;
  return (
    <aside className="inspector-right" aria-label="Unit Inspector">
      <div className="hud-group" style={{ justifyContent: "space-between", marginBottom: 8 }}>
        <div>
          <strong>{unit.callsign}</strong> <span className="mono muted">{unit.serialNumber}</span>
          <div className="hud-group" style={{ marginTop: 4 }}>
            <span className="pill">{unit.loadout}</span>
            <span className="model-badge" title={`Model: ${unit.modelId}`}>
              <span style={{ color: unit.accentColor }}>{SHAPE_GLYPH[unit.modelShape]}</span>
              {unit.modelShort}
            </span>
          </div>
        </div>
        <button type="button" className="btn" onClick={props.onClose}>Close</button>
      </div>
      <DiagnosticsBlock unit={unit} />
      <TimelineBlock unit={unit} onExport={(e) => props.onExportEntryCard(unit, e)} />
      <SponsorConsoleBlock
        unit={unit}
        orbitalPingArmed={props.orbitalPingArmed}
        orbitalPingPreview={props.orbitalPingPreview}
        onArmOrbitalPing={props.onArmOrbitalPing}
        onSendDirective={props.onSendDirective}
      />
      <div className="card">
        <h4>Firmware Standing Orders &amp; Contacts Ledger</h4>
        {unit.standingOrders.map((o) => (
          <div key={o.id} className="mono muted">when {o.condition} → {o.action}</div>
        ))}
        {unit.contacts.map((c) => (
          <div key={c.callsign} style={{ marginTop: 6, fontSize: 12 }}>
            <strong>{c.callsign}</strong> <span className="muted">({c.lastSeen} @ {c.coords})</span>: {c.summary}
          </div>
        ))}
      </div>
    </aside>
  );
}
