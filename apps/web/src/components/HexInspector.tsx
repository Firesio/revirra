import type { ReactElement } from "react";
import { formatBiome, formatCoords, formatLandmark, formatMaterial, formatPoi, formatStructure } from "../display-format.js";
import type { MapHexCell } from "../types.js";

function MetricBar(props: { readonly label: string; readonly value: number; readonly warnBelow?: number }): ReactElement {
  const pct = Math.round(Math.max(0, Math.min(1, props.value)) * 100);
  const warn = props.warnBelow !== undefined && props.value < props.warnBelow;
  return (
    <div style={{ marginTop: 6 }}>
      <div className="muted" style={{ display: "flex", justifyContent: "space-between" }}>
        <span>{props.label}</span>
        <span>{pct}%</span>
      </div>
      <div className="bar-track"><div className={warn ? "bar-fill bar-warn" : "bar-fill"} style={{ width: `${String(pct)}%` }} /></div>
    </div>
  );
}

function ExploredDetails(props: { readonly cell: MapHexCell }): ReactElement {
  const { cell } = props;
  const groundEntries = cell.groundItems ? Object.entries(cell.groundItems) : [];
  return (
    <>
      <div className="card">
        <h4>Ecological Status</h4>
        <MetricBar label="Soil Health" value={cell.soilHealth} warnBelow={0.35} />
        <MetricBar label="Biomass Growth" value={cell.biomass} />
        <MetricBar label="Air Purity" value={cell.airPurity} warnBelow={0.45} />
      </div>
      {cell.poi ? (
        <div className="card">
          <h4>Landmark: {formatPoi(cell.poi.kind)}</h4>
          <div className="muted">{cell.poi.kind === "bio_vault" ? (cell.poi.intactCryoCore ? `Cryo-Core Intact · ${cell.poi.bioSamplesRemaining ?? 3} viable bio-samples` : "Cryo-Core Stripped · Samples Lost") : "Surveyable surface site"}</div>
        </div>
      ) : null}
      {cell.structures.length > 0 ? (
        <div className="card">
          <h4>Built Structures</h4>
          {cell.structures.map((s) => (
            <div key={s.id} style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5, marginTop: 4 }}>
              <span>{formatStructure(s.template)}</span>
              <span className={s.status === "OPERATIONAL" ? "pill pill-green" : "pill pill-warn"}>{s.status === "OPERATIONAL" ? "Online" : s.status === "IN_PROGRESS" ? "Building" : "Faulted"}</span>
            </div>
          ))}
        </div>
      ) : null}
      {groundEntries.length > 0 ? <div className="card"><h4>Staged Ground Cache</h4><div className="chip-row">{groundEntries.map(([m, q]) => <span key={m} className="pill">{formatMaterial(m)}: {q} kg</span>)}</div></div> : null}
      {cell.depositTags && cell.depositTags.length > 0 ? <div className="card"><h4>Rich Surface Deposits</h4><div className="chip-row">{cell.depositTags.map((m) => <span key={m} className="pill">{formatMaterial(m)}</span>)}</div></div> : null}
    </>
  );
}

export function HexInspector(props: { readonly cell: MapHexCell; readonly onClose: () => void; readonly onPingSite: (cell: MapHexCell) => void }): ReactElement {
  const { cell } = props;
  const title = formatLandmark(cell);
  const biome = formatBiome(cell.biome);
  const subtitle = title === biome ? `Elevation ${cell.elevationM}m` : `${biome} · ${cell.elevationM}m`;
  return (
    <aside className="inspector-right" aria-label="Site Inspector">
      <div className="inspector-sticky">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
          <div>
            <strong style={{ fontSize: 15 }}>{title}</strong>
            <div className="muted" style={{ marginTop: 2 }}>{subtitle}</div>
            <div className="mono muted" style={{ marginTop: 2 }}>{formatCoords(cell.lat, cell.lon)}</div>
          </div>
          <button type="button" className="btn" onClick={props.onClose}>Close</button>
        </div>
      </div>
      <div className="inspector-body">
        {cell.explored ? <ExploredDetails cell={cell} /> : <div className="card"><h4>Unexplored Sector</h4><p className="muted" style={{ margin: 0 }}>Hidden beneath aerosol haze. Ping this coordinate to direct a Surveyor to inspect it.</p></div>}
        <button type="button" className="btn btn-primary" style={{ width: "100%" }} onClick={() => props.onPingSite(cell)}>🛰 Ping This Site</button>
      </div>
    </aside>
  );
}
