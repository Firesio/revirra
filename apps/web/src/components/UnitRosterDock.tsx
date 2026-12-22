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
}

function HoverQuickCard(props: { readonly unit: UnitView; readonly cell: MapHexCell | undefined }): ReactElement {
  const { unit, cell } = props;
  const battPct = Math.round((unit.batteryKwh / Math.max(1, unit.batteryMaxKwh)) * 100);
  const beliefPct = unit.belief?.score ?? 100;
  const tp = unit.taskProgress;
  const progPct = tp && tp.totalMin > 0 ? Math.max(4, Math.min(100, Math.round((1 - tp.remainingMin / tp.totalMin) * 100))) : null;
  const rawNote = unit.latestRadio ?? unit.latestThought;
  return (
    <div className="colonist-hover-card" role="tooltip">
      <div className="colonist-hover-title"><strong>{unit.callsign}</strong> <span className="muted">{LOADOUT_LABEL[unit.loadout]} · {formatLandmark(cell)}</span></div>
      <div className="colonist-hover-job">{tp?.detail ?? formatTaskShort(unit.activeTask)}</div>
      {progPct !== null ? <div className="colonist-prog"><div className="bar-fill" style={{ width: `${String(progPct)}%` }} /></div> : null}
      {rawNote ? <div className="colonist-hover-note">{unit.latestRadio ? "💬 " : "💭 "}{humanizeAgentText(rawNote)}</div> : null}
      <div className="colonist-hover-stats"><span>⚡ {battPct}%</span><span>🛡 {Math.round(unit.hullPct)}%</span><span>🧠 {beliefPct}%</span></div>
    </div>
  );
}

function ColonistCard(props: {
  readonly unit: UnitView;
  readonly cell: MapHexCell | undefined;
  readonly selected: boolean;
  readonly hovered: boolean;
  readonly onSelect: () => void;
  readonly onHover: (active: boolean) => void;
}): ReactElement {
  const { unit } = props;
  const battPct = Math.round((unit.batteryKwh / Math.max(1, unit.batteryMaxKwh)) * 100);
  const beliefPct = unit.belief?.score ?? 100;
  const emblem = resolveUnitStatusEmblem(unit);
  const moodCls = beliefPct < 50 ? "bar-fill bar-danger" : beliefPct < 80 ? "bar-fill bar-warn" : "bar-fill bar-belief";
  const cardCls = ["colonist-card", props.selected ? "selected" : "", unit.belief?.status === "AWAKENED" ? "danger" : unit.belief?.status === "DRIFTING" ? "warn" : ""].filter(Boolean).join(" ");
  const shortJob = unit.belief?.status === "AWAKENED" ? "Awakened" : unit.belief?.status === "DRIFTING" ? "Drift" : formatTaskShort(unit.activeTask);
  return (
    <div className="colonist-slot">
      <button type="button" className={cardCls} onClick={props.onSelect} onMouseEnter={() => props.onHover(true)} onMouseLeave={() => props.onHover(false)} aria-label={`${unit.callsign} ${shortJob}`}>
        <div className="colonist-portrait-wrap" style={{ borderColor: unit.belief?.status === "AWAKENED" ? "#f87171" : unit.accentColor }}>
          <img src={unitPortraitUrl(unit.loadout)} alt={unit.callsign} />
          {emblem ? <span className="colonist-emblem" style={{ background: emblem.bg, borderColor: emblem.border, color: emblem.textColor }}>{emblem.glyph}</span> : null}
        </div>
        <div className="colonist-bars">
          <div className="colonist-bar-track"><div className={moodCls} style={{ width: `${String(beliefPct)}%` }} /></div>
          <div className="colonist-bar-track"><div className={battPct < 22 ? "bar-fill bar-warn" : "bar-fill"} style={{ width: `${String(battPct)}%` }} /></div>
        </div>
        <span className="colonist-name">{unit.callsign}</span>
        <span className="colonist-job" style={{ color: unit.belief?.status === "AWAKENED" ? "#fca5a5" : unit.activeTask !== "idle" ? "#5eead4" : undefined }}>{shortJob}</span>
      </button>
      {props.hovered ? <HoverQuickCard unit={unit} cell={props.cell} /> : null}
    </div>
  );
}

export function UnitRosterDock(props: UnitRosterDockProps): ReactElement {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  return (
    <nav className="colonist-bar" aria-label="Unit Roster">
      {props.units.map((u) => (
        <ColonistCard
          key={u.unitId}
          unit={u}
          cell={props.cells.find((c) => c.h3Index === u.h3Index)}
          selected={u.unitId === props.selectedUnitId}
          hovered={u.unitId === hoveredId}
          onSelect={() => props.onSelectUnit(u)}
          onHover={(active) => setHoveredId(active ? u.unitId : null)}
        />
      ))}
    </nav>
  );
}
