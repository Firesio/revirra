import { useState, type ReactElement } from "react";
import { LOADOUT_LABEL, formatLandmark, humanizeAgentText } from "../display-format.js";
import { unitPortraitUrl } from "../sprite-atlas.js";
import type { MapHexCell, UnitView } from "../types.js";
import { jobText, resolveUnitStatus } from "../unit-status-badge.js";
import { Icon } from "./Icon.js";

export interface UnitRosterDockProps {
  readonly units: readonly UnitView[];
  readonly cells: readonly MapHexCell[];
  readonly selectedUnitId: string | null;
  /** The viewer's own robots come first. */
  readonly ownedIds: readonly string[];
  readonly onSelectUnit: (unit: UnitView) => void;
}

function HoverQuickCard(props: { readonly unit: UnitView; readonly cell: MapHexCell | undefined }): ReactElement {
  const { unit, cell } = props;
  const battPct = Math.round((unit.batteryKwh / Math.max(1, unit.batteryMaxKwh)) * 100);
  const beliefPct = unit.belief?.score ?? 100;
  const tp = unit.taskProgress;
  const progPct = tp && tp.totalMin > 0 ? Math.max(4, Math.min(100, Math.round((1 - tp.remainingMin / tp.totalMin) * 100))) : null;
  return (
    <div className="colonist-hover-card" role="tooltip">
      <div className="colonist-hover-title"><strong>{unit.callsign}</strong> <span className="muted">{LOADOUT_LABEL[unit.loadout]} · {formatLandmark(cell)}</span></div>
      <div className="colonist-hover-job">{jobText(unit)}</div>
      {progPct !== null ? <div className="colonist-prog"><div className="bar-fill" style={{ width: `${String(progPct)}%` }} /></div> : null}
      {unit.latestRadio ? <div className="colonist-hover-note"><Icon name="radio" size={13} /> “{humanizeAgentText(unit.latestRadio)}”</div> : null}
      <div className="colonist-hover-stats"><span>Battery {battPct}%</span><span>Hull {Math.round(unit.hullPct)}%</span><span>Belief {beliefPct}%</span></div>
    </div>
  );
}

function ColonistCard(props: {
  readonly unit: UnitView;
  readonly selected: boolean;
  readonly onSelect: () => void;
  readonly onHover: (active: boolean) => void;
}): ReactElement {
  const { unit } = props;
  const battPct = Math.round((unit.batteryKwh / Math.max(1, unit.batteryMaxKwh)) * 100);
  const beliefPct = unit.belief?.score ?? 100;
  const status = resolveUnitStatus(unit);
  const moodCls = beliefPct < 50 ? "bar-fill bar-danger" : beliefPct < 80 ? "bar-fill bar-warn" : "bar-fill bar-belief";
  const cardCls = ["colonist-card", props.selected ? "selected" : "", unit.belief?.status === "AWAKENED" ? "danger" : unit.belief?.status === "DRIFTING" ? "warn" : ""].filter(Boolean).join(" ");
  return (
    <div className="colonist-slot">
      <button type="button" className={cardCls} onClick={props.onSelect} onMouseEnter={() => props.onHover(true)} onMouseLeave={() => props.onHover(false)} aria-label={`${unit.callsign}, ${status.label}, battery ${String(battPct)}%`}>
        <div className="colonist-portrait-wrap" style={{ borderColor: unit.belief?.status === "AWAKENED" ? "#f87171" : unit.accentColor }}>
          <img src={unitPortraitUrl(unit.loadout)} alt={unit.callsign} />
          {status.quiet ? null : <span className="colonist-emblem" style={{ background: status.bg, borderColor: status.border, color: status.textColor }}><Icon name={status.icon} size={12} /></span>}
        </div>
        <div className="colonist-bars">
          <div className="colonist-bar-track"><div className={moodCls} style={{ width: `${String(beliefPct)}%` }} /></div>
          <div className="colonist-bar-track"><div className={battPct < 22 ? "bar-fill bar-warn" : "bar-fill"} style={{ width: `${String(battPct)}%` }} /></div>
        </div>
        <span className="colonist-name">{unit.callsign}</span>
        <span className="colonist-job" style={status.quiet ? undefined : { color: status.border }}>{status.label}</span>
      </button>
    </div>
  );
}

/** From this many robots on, cards drop their job line and the row scrolls. */
const COMPACT_FROM = 7;

export function isCompactRoster(count: number): boolean {
  return count >= COMPACT_FROM;
}

/** The viewer's own robots, then whoever is losing its grip, then the rest in their usual order. */
function rosterOrder(units: readonly UnitView[], ownedIds: readonly string[]): UnitView[] {
  const rank = (u: UnitView): number => ownedIds.includes(u.unitId) ? 0 : resolveUnitStatus(u).alert ? 1 : 2;
  return [...units].sort((a, b) => rank(a) - rank(b));
}

export function UnitRosterDock(props: UnitRosterDockProps): ReactElement {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const hovered = props.units.find((u) => u.unitId === hoveredId && u.unitId !== props.selectedUnitId);
  return (
    <div className={isCompactRoster(props.units.length) ? "roster compact" : "roster"}>
      <nav className="colonist-bar" aria-label="Unit Roster">
        {rosterOrder(props.units, props.ownedIds).map((u) => (
          <ColonistCard
            key={u.unitId}
            unit={u}
            selected={u.unitId === props.selectedUnitId}
            onSelect={() => props.onSelectUnit(u)}
            onHover={(active) => setHoveredId(active ? u.unitId : null)}
          />
        ))}
      </nav>
      {hovered ? <HoverQuickCard unit={hovered} cell={props.cells.find((c) => c.h3Index === hovered.h3Index)} /> : null}
    </div>
  );
}
