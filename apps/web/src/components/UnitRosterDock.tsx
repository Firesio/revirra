import { useState, type ReactElement } from "react";
import { LOADOUT_LABEL, formatLandmark, formatTaskShort, humanizeAgentText } from "../display-format.js";
import { unitPortraitUrl } from "../sprite-atlas.js";
import type { MapHexCell, UnitView } from "../types.js";
import { resolveUnitStatusEmblem } from "../unit-status-badge.js";

export interface UnitRosterDockProps {
  readonly units: readonly UnitView[];
  readonly cells: readonly MapHexCell[];
  readonly selectedUnitId: string | null;
  readonly onSelectUnit: (unit: UnitView) => void;
  readonly onHoverUnit?: (unit: UnitView | null) => void;
}

function statusPillInfo(u: UnitView): { readonly text: string; readonly cls: string } {
  if (u.belief?.status === "AWAKENED") return { text: "! AWAKENED", cls: "cam-pill danger" };
  if (u.belief?.status === "DRIFTING") return { text: "? DRIFT", cls: "cam-pill warn" };
  if (u.visor === "sealed-standby" || u.activeTask.startsWith("standby")) return { text: "🛡 STANDBY", cls: "cam-pill standby" };
  if (u.activeTask !== "idle") return { text: `● ${formatTaskShort(u.activeTask).toUpperCase()}`, cls: "cam-pill active" };
  return { text: "● IDLE", cls: "cam-pill" };
}

function CamVitals(props: { readonly unit: UnitView }): ReactElement {
  const { unit } = props;
  const battPct = Math.round((unit.batteryKwh / Math.max(1, unit.batteryMaxKwh)) * 100);
  const hullPct = Math.round(unit.hullPct);
  const beliefPct = unit.belief?.score ?? 100;
  const beliefCls = beliefPct < 50 ? "bar-danger" : beliefPct < 80 ? "bar-warn" : "bar-belief";
  return (
    <div className="cam-vitals">
      <div className="cam-vital-item"><span>⚡ {battPct}%</span><div className="cam-mini-track"><div className={battPct < 22 ? "bar-fill bar-warn" : "bar-fill"} style={{ width: `${String(battPct)}%` }} /></div></div>
      <div className="cam-vital-item"><span>🛡 {hullPct}%</span><div className="cam-mini-track"><div className={hullPct < 35 ? "bar-fill bar-warn" : "bar-fill"} style={{ width: `${String(hullPct)}%` }} /></div></div>
      <div className="cam-vital-item"><span>🧠 {beliefPct}%</span><div className="cam-mini-track"><div className={`bar-fill ${beliefCls}`} style={{ width: `${String(beliefPct)}%` }} /></div></div>
    </div>
  );
}

function CamTile(props: {
  readonly unit: UnitView;
  readonly cell: MapHexCell | undefined;
  readonly selected: boolean;
  readonly onSelect: () => void;
  readonly onHover: (active: boolean) => void;
}): ReactElement {
  const { unit, cell } = props;
  const emblem = resolveUnitStatusEmblem(unit);
  const pill = statusPillInfo(unit);
  const tp = unit.taskProgress;
  const progPct = tp && tp.totalMin > 0 ? Math.max(4, Math.min(100, Math.round((1 - tp.remainingMin / tp.totalMin) * 100))) : null;
  const actionLine = tp?.detail ?? `At ${formatLandmark(cell)}`;
  const rawSub = unit.latestRadio ? `💬 ${unit.latestRadio}` : unit.latestThought ? `💭 ${unit.latestThought}` : "Standing by for uplink.";
  const subText = unit.latestRadio || unit.latestThought ? `${rawSub.slice(0, 2)} ${humanizeAgentText(rawSub.slice(2))}` : rawSub;
  const tileCls = ["cam-tile", props.selected ? "selected" : "", unit.belief?.status === "AWAKENED" ? "cam-tile-danger" : unit.belief?.status === "DRIFTING" ? "cam-tile-warn" : ""].filter(Boolean).join(" ");
  return (
    <button type="button" className={tileCls} onClick={props.onSelect} onMouseEnter={() => props.onHover(true)} onMouseLeave={() => props.onHover(false)}>
      <div className="cam-tile-head">
        <span className="cam-callsign"><span className="cam-dot" style={{ background: unit.accentColor }} />{unit.callsign}<span className="cam-role">{LOADOUT_LABEL[unit.loadout]}</span></span>
        <span className={pill.cls}>{pill.text}</span>
      </div>
      <div className="cam-tile-body">
        <div className="cam-frame">
          <img src={unitPortraitUrl(unit.loadout)} alt={unit.callsign} />
          {emblem ? <span className="cam-badge" style={{ background: emblem.bg, borderColor: emblem.border, color: emblem.textColor }}>{emblem.glyph}</span> : null}
        </div>
        <div className="cam-info">
          <div className="cam-action">{actionLine}</div>
          {progPct !== null ? <div className="cam-prog-track"><div className="cam-prog-fill" style={{ width: `${String(progPct)}%` }} /></div> : null}
          <div className="cam-sub">{subText}</div>
        </div>
      </div>
      <CamVitals unit={unit} />
    </button>
  );
}

export function UnitRosterDock(props: UnitRosterDockProps): ReactElement {
  const [collapsed, setCollapsed] = useState(false);
  if (collapsed) {
    return (
      <button type="button" className="btn cam-dock-reopen" onClick={() => setCollapsed(false)}>
        ▴ Live Cams ({props.units.length})
      </button>
    );
  }
  return (
    <div className="cam-dock-wrap">
      <button type="button" className="cam-dock-toggle" onClick={() => setCollapsed(true)}>▾ Hide Cams</button>
      <nav className="cam-dock" aria-label="Unit Live Feeds">
        {props.units.map((u) => (
          <CamTile
            key={u.unitId}
            unit={u}
            cell={props.cells.find((c) => c.h3Index === u.h3Index)}
            selected={u.unitId === props.selectedUnitId}
            onSelect={() => props.onSelectUnit(u)}
            onHover={(active) => props.onHoverUnit?.(active ? u : null)}
          />
        ))}
      </nav>
    </div>
  );
}
