import type { ReactElement } from "react";
import { formatBiome, formatCoords, formatLandmark, formatMaterial, formatNode, formatPoi, formatStructure } from "../display-format.js";
import { resolveConstructionStage } from "../structure-stages.js";
import type { MapHexCell, StructureView, UnitView } from "../types.js";
import { CloseButton } from "./CloseButton.js";
import { Icon } from "./Icon.js";
import { PlateList } from "./PlateList.js";

const STRUCT_DESC: Readonly<Record<StructureView["template"], string>> = {
  solar_pad: "Generates clean daytime power for docked units.",
  slag_burner: "High-output burner using carbon slag; emits downwind fallout.",
  geothermal_tap: "Steady 24h power tapped from geothermal vents.",
  wind_turbine: "24h wind-driven power turbine.",
  battery_bank: "Stores surplus grid power for night & storms.",
  radio_relay: "Extends regional RF communication horizon.",
  soil_neutralizer: "Raises acidic soil pH toward habitable levels.",
  seed_bed: "Cultivates bio-vault flora into revived green hexes.",
  shelter_repair_bay: "Provides storm shelter and hull repair services.",
  storage_depot: "Protected bulk storage for colony materials.",
  sensor_mast: "Detects storm precursors earlier.",
  water_condenser: "Harvests clean fresh water from atmospheric haze.",
};

function MetricBar(props: { readonly label: string; readonly value: number; readonly warnBelow?: number }): ReactElement {
  const pct = Math.round(Math.max(0, Math.min(1, props.value)) * 100);
  const warn = props.warnBelow !== undefined && props.value < props.warnBelow;
  return (
    <div style={{ marginTop: 6 }}>
      <div className="muted" style={{ display: "flex", justifyContent: "space-between" }}><span>{props.label}</span><span>{pct}%</span></div>
      <div className="bar-track"><div className={warn ? "bar-fill bar-warn" : "bar-fill"} style={{ width: `${String(pct)}%` }} /></div>
    </div>
  );
}

function formatTierBadge(tier?: 1 | 2 | 3): string {
  if (tier === 3) return "MK-III";
  if (tier === 2) return "MK-II";
  return "MK-I";
}

function StructureFocusBody(props: { readonly st: StructureView; readonly units: readonly UnitView[]; readonly onSwitchToHex?: () => void }): ReactElement {
  const { st } = props;
  const stage = resolveConstructionStage(st);
  const progress = st.progressPct ?? stage;
  const integrity = st.integrityPct ?? 100;
  const tierLabel = formatTierBadge(st.tier);
  return (
    <div className="card">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
        <h4 style={{ margin: 0 }}>Condition</h4>
        <div style={{ display: "flex", gap: 4 }}>
          <span className={st.tier && st.tier >= 2 ? "pill pill-green" : "pill"}>{tierLabel}</span>
          <span className={st.status === "OPERATIONAL" ? "pill pill-green" : "pill pill-warn"}>{st.status === "OPERATIONAL" ? "Online" : st.status === "IN_PROGRESS" ? `Stage ${String(stage)}%` : "Faulted"}</span>
        </div>
      </div>
      <div className="muted" style={{ marginBottom: 6 }}>{STRUCT_DESC[st.template]}</div>
      <MetricBar label="Construction Progress" value={progress / 100} warnBelow={1} />
      <MetricBar label="Structural Integrity" value={integrity / 100} warnBelow={0.6} />
      <div className="muted" style={{ marginTop: 8 }}>Built by <strong>{props.units.find((u) => u.unitId === st.ownerUnitId)?.callsign ?? "a chassis no longer here"}</strong></div>
      {st.ownerNodeId ? <div className="muted" style={{ marginTop: 3 }}>Owner <strong>{formatNode(st.ownerNodeId, props.units)}</strong></div> : null}
      {st.gridTag ? <div className="muted" style={{ marginTop: 3 }}>Grid tag: <span className="pill pill-green mono">{st.gridTag}</span></div> : null}
      {st.allowedNodes && st.allowedNodes.length > 0 ? (
        <div className="muted" style={{ marginTop: 6 }}>
          Open to <div className="chip-row" style={{ marginTop: 3 }}>{st.allowedNodes.map((n) => <span key={n} className="pill">{formatNode(n, props.units)}</span>)}</div>
        </div>
      ) : null}
      {props.onSwitchToHex ? <button type="button" className="mini-btn" style={{ marginTop: 8 }} onClick={props.onSwitchToHex}>View Terrain Tile</button> : null}
    </div>
  );
}

function PoiFocusBody(props: { readonly cell: MapHexCell; readonly onSwitchToHex?: () => void }): ReactElement | null {
  const poi = props.cell.poi; if (!poi) return null;
  const intact = poi.intactCryoCore !== false;
  return (
    <div className="card">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
        <h4 style={{ margin: 0 }}>Landmark</h4>
        <span className={poi.kind === "bio_vault" && !intact ? "pill pill-warn" : "pill pill-green"}>{poi.kind === "bio_vault" ? (intact ? "Cryo Intact" : "Stripped") : "Landmark"}</span>
      </div>
      <div className="muted">{poi.kind === "bio_vault" ? (intact ? `${String(poi.bioSamplesRemaining ?? 3)}/3 viable bio-samples preserved. Stripping the cryo-bus grants 4.5 kWh emergency power but kills remaining seeds.` : "Cryo-bus stripped; all seed samples lost.") : "Pre-exodus landmark site with surveyable resources and salvage."}</div>
      {props.cell.depositTags && props.cell.depositTags.length > 0 ? <div className="chip-row" style={{ marginTop: 8 }}>{props.cell.depositTags.map((m) => <span key={m} className="pill">{formatMaterial(m)}</span>)}</div> : null}
      {props.onSwitchToHex ? <button type="button" className="mini-btn" style={{ marginTop: 8 }} onClick={props.onSwitchToHex}>View Terrain Tile</button> : null}
    </div>
  );
}

function ExploredDetails(props: { readonly cell: MapHexCell; readonly units: readonly UnitView[] }): ReactElement {
  const { cell } = props;
  const groundEntries = cell.groundItems ? Object.entries(cell.groundItems) : [];
  return (
    <>
      <div className="card"><h4>Ecological Status</h4><MetricBar label="Soil Health" value={cell.soilHealth} warnBelow={0.35} /><MetricBar label="Biomass Growth" value={cell.biomass} /><MetricBar label="Air Purity" value={cell.airPurity} warnBelow={0.45} /></div>
      {cell.territoryNodeId || cell.territoryGridTag ? (
        <div className="card">
          <h4>Operational Grid</h4>
          <div className="chip-row">
            {cell.territoryNodeId ? <span className="pill">{formatNode(cell.territoryNodeId, props.units)}</span> : null}
            {cell.territoryGridTag ? <span className="pill pill-green mono">{cell.territoryGridTag}</span> : null}
          </div>
        </div>
      ) : null}
      {cell.structures.length > 0 ? <div className="card"><h4>Built Structures</h4>{cell.structures.map((s) => <div key={s.id} className="row-between" style={{ marginTop: 4 }}><span>{formatStructure(s.template)}{s.tier && s.tier >= 2 ? ` (${formatTierBadge(s.tier)})` : ""}</span><span className={s.status === "OPERATIONAL" ? "pill pill-green" : "pill pill-warn"}>{s.status === "OPERATIONAL" ? "Online" : `${String(s.progressPct ?? 0)}%`}</span></div>)}</div> : null}
      <PlateList title="Plates Left Here" plates={cell.plates} />
      {groundEntries.length > 0 ? <div className="card"><h4>Staged Ground Cache</h4><div className="chip-row">{groundEntries.map(([m, q]) => <span key={m} className="pill">{formatMaterial(m)}: {q} kg</span>)}</div></div> : null}
      {cell.depositTags && cell.depositTags.length > 0 ? <div className="card"><h4>Rich Surface Deposits</h4><div className="chip-row">{cell.depositTags.map((m) => <span key={m} className="pill">{formatMaterial(m)}</span>)}</div></div> : null}
    </>
  );
}

function terrainLine(cell: MapHexCell, title: string): string {
  if (!cell.explored) return "Not surveyed yet";
  const biome = formatBiome(cell.biome);
  const height = `${String(cell.elevationM)} m above sea level`;
  return biome === title ? height : `${biome} · ${height}`;
}

export function HexInspector(props: {
  readonly cell: MapHexCell;
  readonly units: readonly UnitView[];
  readonly focusKind?: "hex" | "structure" | "poi";
  readonly focusStructureId?: string | null;
  readonly onSwitchToHex?: () => void;
  readonly onClose: () => void;
  readonly onPingSite: (cell: MapHexCell) => void;
}): ReactElement {
  const { cell } = props;
  const focusedSt = props.focusKind === "structure" ? cell.structures.find((s) => s.id === props.focusStructureId) : undefined;
  const focusedPoi = props.focusKind === "poi" && cell.poi ? cell.poi : undefined;
  const title = focusedSt ? formatStructure(focusedSt.template) : focusedPoi ? formatPoi(focusedPoi.kind) : formatLandmark(cell);
  const subtitle = focusedSt ? `Built at ${formatLandmark(cell)}` : focusedPoi ? `${formatBiome(cell.biome)}` : terrainLine(cell, title);
  return (
    <aside className="side-panel" aria-label={focusedSt ? "Structure Inspector" : focusedPoi ? "Landmark Inspector" : "Site Inspector"}>
      <div className="inspector-sticky">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
          <div><strong className="panel-title">{title}</strong><div className="muted" style={{ marginTop: 2 }}>{subtitle}</div><div className="mono muted" style={{ marginTop: 2 }}>{formatCoords(cell.lat, cell.lon)}</div></div>
          <CloseButton onClose={props.onClose} />
        </div>
      </div>
      <div className="inspector-body">
        {focusedSt ? <StructureFocusBody st={focusedSt} units={props.units} onSwitchToHex={props.onSwitchToHex} /> : null}
        {focusedPoi ? <PoiFocusBody cell={cell} onSwitchToHex={props.onSwitchToHex} /> : null}
        {cell.explored ? <ExploredDetails cell={cell} units={props.units} /> : <div className="card"><h4>Uncharted</h4><p className="muted" style={{ margin: 0 }}>Hidden beneath aerosol haze. Ping this coordinate to direct a Surveyor to inspect it.</p></div>}
        <button type="button" className="btn btn-primary" style={{ width: "100%" }} onClick={() => props.onPingSite(cell)}><Icon name="ping" size={15} />Ping this site</button>
      </div>
    </aside>
  );
}
