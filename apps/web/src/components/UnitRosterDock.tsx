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
        const jobLabel = u.taskProgress?.detail ?? formatTaskShort(u.activeTask);
        const beliefWarn = u.belief && u.belief.status !== "IMMERSIVE" ? u.belief.status : null;
        return (
          <button
            key={u.unitId}
            type="button"
            className={selected ? "roster-chip selected" : "roster-chip"}
            onClick={() => props.onSelectUnit(u)}
          >
            <img className="roster-portrait" src={unitPortraitUrl(u.loadout)} alt={u.callsign} />
            <span className="roster-meta">
              <span className="roster-name">
                {u.callsign}
                {beliefWarn ? <span style={{ marginLeft: 5, color: beliefWarn === "AWAKENED" ? "#f87171" : "#fbbf24" }} title={`Reality Anchor: ${beliefWarn}`}>●</span> : null}
              </span>
              <span className="roster-sub" style={{ color: battPct < 20 ? "#fbbf24" : undefined }}>
                {battPct}% · {jobLabel}
              </span>
            </span>
          </button>
        );
      })}
    </nav>
  );
}
