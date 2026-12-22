/** What is known about one spot on Earth: everything where somebody surveyed it, only the lie of the land elsewhere. */

import { classifyBiome, type GroundSample } from "@revirra/kernel";
import type { ReactElement } from "react";
import { formatBiome, formatCoords, formatGround, formatMaterial, formatNode, formatPoi, formatStructure } from "../display-format.js";
import type { LatLon } from "../geo.js";
import { dayPartAt } from "../sun.js";
import type { GroundView, PoiKind, StructureTemplate, StructureView, UnitView } from "../types.js";
import { CloseButton } from "./CloseButton.js";
import { Icon } from "./Icon.js";
import { PlateList } from "./PlateList.js";

const STRUCTURE_NOTE: Readonly<Record<StructureTemplate, string>> = {
  solar_pad: "Clean power while the sun is up.",
  slag_burner: "A lot of power from carbon slag. Its fallout drifts downwind.",
  geothermal_tap: "Steady power from the heat below, day and night.",
  wind_turbine: "Power from the wind, day and night.",
  battery_bank: "Keeps power for the night and for storms.",
  radio_relay: "Carries radio beyond the horizon.",
  soil_neutralizer: "Takes the acid out of the soil.",
  seed_bed: "Grows vault seeds until the land lives again.",
  shelter_repair_bay: "Shelter from storms, and hull repairs.",
  storage_depot: "Dry storage for materials.",
  sensor_mast: "Sees storms coming earlier.",
  water_condenser: "Draws clean water from the haze.",
  landing_pad: "Launches and catches pods.",
};

const POI_NOTE: Readonly<Record<Exclude<PoiKind, "bio_vault">, string>> = {
  geothermal_vent: "Hot gas from deep below. A geothermal tap here gives power day and night.",
  clean_spring: "Water that never turned acid. There are few of these left.",
  tech_ruin: "Machines from before people left. Good for precision parts.",
  urban_ruin: "What is left of a town. Steel and copper for whoever digs.",
  refinery_slag: "Waste from the old refineries. It burns well and poisons what lies downwind.",
  fordable_ruin: "A fallen bridge, still the easiest way across.",
  black_box: "The last recording of something that crashed here.",
  alkaline_ridge: "Rock that takes the acid out of soil.",
  debris_crater: "Something fell from orbit. The metal is worth a trip.",
};

const TIER = { 1: "MK-I", 2: "MK-II", 3: "MK-III" } as const;

function Meter(props: { readonly label: string; readonly share: number; readonly warnBelow?: number }): ReactElement {
  const pct = Math.round(Math.max(0, Math.min(1, props.share)) * 100);
  return (
    <div style={{ marginTop: 6 }}>
      <div className="muted row-between"><span>{props.label}</span><span>{pct}%</span></div>
      <div className="bar-track"><div className={props.warnBelow !== undefined && props.share < props.warnBelow ? "bar-fill bar-warn" : "bar-fill"} style={{ width: `${String(pct)}%` }} /></div>
    </div>
  );
}

function StructureCard(props: { readonly st: StructureView; readonly units: readonly UnitView[]; readonly isNight: boolean }): ReactElement {
  const { st, units } = props;
  const online = st.status === "OPERATIONAL"; const asleep = online && st.template === "solar_pad" && props.isNight;
  return (
    <div className="card">
      <div className="row-between">
        <h4 style={{ margin: 0 }}>{formatStructure(st.template)}{st.tier > 1 ? ` ${TIER[st.tier]}` : ""}</h4>
        <span className={online && !asleep ? "pill pill-green" : "pill pill-warn"}>{asleep ? "Dark until sunrise" : online ? "Online" : st.status === "IN_PROGRESS" ? `Building, ${String(st.progressPct)}%` : "Broken"}</span>
      </div>
      <div className="muted">{STRUCTURE_NOTE[st.template]}</div>
      {st.status === "IN_PROGRESS" ? null : <Meter label="Condition" share={st.integrityPct / 100} warnBelow={0.6} />}
      <div className="muted" style={{ marginTop: 6 }}>Built by <strong>{units.find((u) => u.unitId === st.ownerUnitId)?.callsign ?? "a chassis no longer here"}</strong>, {formatNode(st.ownerNodeId, units)}</div>
      {st.gridTag ? <div className="muted">Part of <strong>{st.gridTag}</strong></div> : null}
      {st.allowedNodes.length > 0 ? <div className="muted">Open to {st.allowedNodes.map((n) => formatNode(n, units)).join(", ")}</div> : null}
    </div>
  );
}

function LandmarkCard(props: { readonly cell: GroundView }): ReactElement | null {
  const { poi } = props.cell;
  if (!poi) return null;
  const isVault = poi.kind === "bio_vault"; const intact = poi.intactCryoCore !== false;
  const samples = poi.bioSamplesRemaining ?? 0;
  return (
    <div className="card">
      <div className="row-between"><h4 style={{ margin: 0 }}>{formatPoi(poi.kind)}</h4>{isVault ? <span className={intact ? "pill pill-green" : "pill pill-warn"}>{intact ? "Still frozen" : "Stripped"}</span> : null}</div>
      <div className="muted">{poi.kind !== "bio_vault" ? POI_NOTE[poi.kind] : intact ? `${String(samples)} seed samples are still alive in here. Its power core could save a robot, and would kill them.` : "Somebody took the power core. The seeds are gone."}</div>
    </div>
  );
}

/** Robots hide each other and what stands beneath them on the map, so each one is also reachable here. */
function RobotsHere(props: { readonly units: readonly UnitView[]; readonly onShowUnit: (unitId: string) => void }): ReactElement | null {
  if (props.units.length === 0) return null;
  return <div className="card"><h4>Here now</h4><div className="chip-row">{props.units.map((u) => <button key={u.unitId} type="button" className="btn" onClick={() => { props.onShowUnit(u.unitId); }}><span className="robot-dot" style={{ background: u.color, margin: 0 }} />{u.callsign}</button>)}</div></div>;
}

function SurveyedGround(props: { readonly cell: GroundView; readonly units: readonly UnitView[]; readonly isNight: boolean }): ReactElement {
  const { cell, units } = props;
  const cache = Object.entries(cell.groundItems ?? {}); const deposits = cell.depositTags ?? [];
  return (
    <>
      <LandmarkCard cell={cell} />
      {cell.structures.map((st) => <StructureCard key={st.id} st={st} units={units} isNight={props.isNight} />)}
      <div className="card"><h4>Life</h4><Meter label="Soil" share={cell.soilHealth} warnBelow={0.35} /><Meter label="Plants" share={cell.biomass} /><Meter label="Air" share={cell.airPurity} warnBelow={0.45} />
        {cell.territoryNodeId ? <div className="muted" style={{ marginTop: 8 }}>Worked by <strong>{formatNode(cell.territoryNodeId, units)}</strong></div> : null}
      </div>
      <PlateList title="Plates left here" plates={cell.plates} />
      {cache.length > 0 ? <div className="card"><h4>Left on the ground</h4><div className="chip-row">{cache.map(([m, kg]) => <span key={m} className="pill">{formatMaterial(m)}: {kg} kg</span>)}</div></div> : null}
      {deposits.length > 0 ? <div className="card"><h4>Rich in</h4><div className="chip-row">{deposits.map((m) => <span key={m} className="pill">{formatMaterial(m)}</span>)}</div></div> : null}
    </>
  );
}

function landLine(terrain: GroundSample | undefined, at: LatLon): string {
  if (!terrain) return "";
  if (!terrain.isLand) return "Acid sea";
  return `${formatBiome(classifyBiome(terrain, at, null))}, ${Math.round(terrain.elevationM).toLocaleString("en-US")} m above sea level`;
}

export interface SitePanelProps {
  readonly at: LatLon;
  readonly place: string;
  readonly cell: GroundView | undefined;
  readonly terrain: GroundSample | undefined;
  readonly units: readonly UnitView[];
  readonly epochMin: number;
  /** The viewer's own robots, which can be pointed here. */
  readonly own: readonly UnitView[];
  readonly onPing: (unitId: string) => void;
  readonly onShowUnit: (unitId: string) => void;
  readonly onClose: () => void;
}

export function SitePanel(props: SitePanelProps): ReactElement {
  const { at, cell, terrain, units, own } = props;
  const isNight = dayPartAt(props.epochMin, at) === "Night";
  return (
    <aside className="side-panel" aria-label="Place">
      <div className="panel-head row-between">
        <div><strong className="panel-title">{cell ? formatGround(cell) : props.place}</strong>{cell ? <div className="muted">{props.place}</div> : null}<div className="muted">{landLine(terrain, at)}</div><div className="muted">{formatCoords(at.lat, at.lon)}</div></div>
        <CloseButton onClose={props.onClose} />
      </div>
      <div className="panel-body">
        {cell ? <RobotsHere units={units.filter((u) => !u.transit && u.h3Index === cell.h3Index)} onShowUnit={props.onShowUnit} /> : null}
        {cell ? <SurveyedGround cell={cell} units={units} isNight={isNight} /> : <p className="muted">{terrain && !terrain.isLand ? "Nothing on wheels gets here." : "Nobody has surveyed this ground yet."}</p>}
        {own.length > 0 && terrain?.isLand !== false ? <div className="card"><h4>Ask a robot to look here</h4><div className="chip-row">{own.map((u) => <button key={u.unitId} type="button" className="btn" onClick={() => { props.onPing(u.unitId); }}><Icon name="ping" size={14} />{u.callsign}</button>)}</div></div> : null}
      </div>
    </aside>
  );
}
