/** The viewer's own robots, and any robot that is losing its grip on the world. Everybody else is in the Chronicle. */

import type { ReactElement } from "react";
import { spriteUrl, unitSpriteKey } from "../sprite-atlas.js";
import { fleetToShow } from "../fleet.js";
import type { UnitView } from "../types.js";
import { resolveUnitStatus } from "../unit-status-badge.js";
import { Icon } from "./Icon.js";

function RobotCard(props: { readonly unit: UnitView; readonly selected: boolean; readonly onSelect: () => void }): ReactElement {
  const { unit } = props;
  const battery = Math.round((unit.batteryKwh / Math.max(1, unit.batteryMaxKwh)) * 100);
  const status = resolveUnitStatus(unit);
  return (
    <button type="button" className={`robot-card${props.selected ? " selected" : ""}${status.alert ? " alert" : ""}`} onClick={props.onSelect} aria-label={`${unit.callsign}, ${status.label}, battery ${String(battery)}%`}>
      <span className="robot-portrait" style={{ borderColor: status.alert ? status.border : unit.color }}>
        <img src={spriteUrl(unitSpriteKey(unit.loadout))} alt="" width={40} height={40} />
        {status.quiet ? null : <span className="robot-emblem" style={{ background: status.bg, borderColor: status.border, color: status.textColor }}><Icon name={status.icon} size={12} /></span>}
      </span>
      <span className="robot-name">{unit.callsign}</span>
      <span className="bar-track thin"><span className={battery < 22 ? "bar-fill bar-warn" : "bar-fill"} style={{ width: `${String(battery)}%` }} /></span>
    </button>
  );
}

export function FleetBar(props: { readonly units: readonly UnitView[]; readonly ownedIds: readonly string[]; readonly selectedId: string | null; readonly onSelect: (unit: UnitView) => void }): ReactElement | null {
  const groups = fleetToShow(props.units, props.ownedIds);
  if (groups.length === 0) return null;
  return (
    <nav className="fleet" aria-label="Robots to watch">
      {groups.map((g) => (
        <section key={g.title} className="fleet-group">
          <span className="fleet-title">{g.title}</span>
          <div className="fleet-cards">{g.units.map((u) => <RobotCard key={u.unitId} unit={u} selected={u.unitId === props.selectedId} onSelect={() => { props.onSelect(u); }} />)}</div>
        </section>
      ))}
    </nav>
  );
}
