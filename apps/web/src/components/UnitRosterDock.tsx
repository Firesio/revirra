import type { ReactElement } from "react";
import { formatTaskShort } from "../display-format.js";
import { unitPortraitUrl } from "../sprite-atlas.js";
import type { UnitView } from "../types.js";

export function UnitRosterDock(props: {
  readonly units: readonly UnitView[];
  readonly selectedUnitId: string | null;
  readonly onSelectUnit: (unit: UnitView) => void;
}): ReactElement {
  return (
    <nav className="roster-dock" aria-label="Active Units">
      {props.units.map((u) => {
        const battPct = Math.round((u.batteryKwh / Math.max(1, u.batteryMaxKwh)) * 100);
        const selected = u.unitId === props.selectedUnitId;
        return (
          <button
            key={u.unitId}
            type="button"
            className={selected ? "roster-chip selected" : "roster-chip"}
            onClick={() => props.onSelectUnit(u)}
          >
            <img className="roster-portrait" src={unitPortraitUrl(u.loadout)} alt={u.callsign} />
            <span className="roster-meta">
              <span className="roster-name">{u.callsign}</span>
              <span className="roster-sub" style={{ color: battPct < 20 ? "#fbbf24" : undefined }}>
                {battPct}% · {formatTaskShort(u.activeTask)}
              </span>
            </span>
          </button>
        );
      })}
    </nav>
  );
}
