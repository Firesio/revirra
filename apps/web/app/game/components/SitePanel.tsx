/** What is known about one spot on Earth: everything where somebody surveyed it, only the lie of the land elsewhere. */

import { classifyBiome, type GroundSample } from "@revirra/kernel";
import type { ReactElement } from "react";
import { Button } from "../../ui/button.tsx";
import { Card, CardTitle, Chips, MUTED, Pill } from "../../ui/card.tsx";
import { cn } from "../../ui/cn.ts";
import { Meter } from "../../ui/meter.tsx";
import { formatBiome, formatCoords, formatGround, formatMaterial, formatNode, formatPoi, formatStructure, humanizeAgentText } from "../display-format.js";
import type { LatLon } from "../geo.js";
import { materialSpriteUrl } from "../sprite-atlas.js";
import { dayPartAt } from "../sun.js";
import type { GroundView, PoiKind, StructureTemplate, StructureView, UnitView } from "../types.js";
import { CloseButton } from "./CloseButton.js";
import { Icon } from "./Icon.js";
import { PlateList } from "./PlateList.js";
import { SidePanel } from "./SidePanel.js";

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
  orbital_debris_crater: "Something fell from orbit. The metal is worth a trip.",
  supply_drop_pod: "A supply pod from orbit. Whoever gets here first may keep what is inside.",
};

const TIER = { 1: "MK-I", 2: "MK-II", 3: "MK-III" } as const;

const ROW = "flex items-center justify-between gap-2";

function Level(props: { readonly label: string; readonly share: number; readonly warnBelow?: number }): ReactElement {
  const pct = Math.round(Math.max(0, Math.min(1, props.share)) * 100);
  return (
    <div className="mt-1.5">
      <div className={cn(MUTED, ROW)}><span>{props.label}</span><span>{pct}%</span></div>
      <Meter pct={pct} warn={props.warnBelow !== undefined && props.share < props.warnBelow} />
    </div>
  );
}

function StructureCard(props: { readonly st: StructureView; readonly units: readonly UnitView[]; readonly isNight: boolean }): ReactElement {
  const { st, units } = props;
  const online = st.status === "OPERATIONAL"; const asleep = online && st.template === "solar_pad" && props.isNight;
  return (
    <Card>
      <div className={ROW}>
        <CardTitle className="">{formatStructure(st.template)}{st.tier > 1 ? ` ${TIER[st.tier]}` : ""}</CardTitle>
        <Pill tone={online && !asleep ? "green" : "warn"}>{asleep ? "Dark until sunrise" : online ? "Online" : st.status === "IN_PROGRESS" ? `Building, ${String(st.progressPct)}%` : "Broken"}</Pill>
      </div>
      <div className={MUTED}>{STRUCTURE_NOTE[st.template]}</div>
      {st.status === "IN_PROGRESS" ? null : <Level label="Condition" share={st.integrityPct / 100} warnBelow={0.6} />}
      <div className={cn(MUTED, "mt-1.5")}>Built by <strong>{units.find((u) => u.unitId === st.ownerUnitId)?.callsign ?? "a chassis no longer here"}</strong>, {formatNode(st.ownerNodeId, units)}</div>
      {st.gridTag ? <div className={MUTED}>Part of <strong>{st.gridTag}</strong></div> : null}
      {st.allowedNodes.length > 0 ? <div className={MUTED}>Open to {st.allowedNodes.map((n) => formatNode(n, units)).join(", ")}</div> : null}
    </Card>
  );
}

function LandmarkCard(props: { readonly cell: GroundView }): ReactElement | null {
  const { poi } = props.cell;
  if (!poi) return null;
  const isVault = poi.kind === "bio_vault"; const intact = poi.intactCryoCore !== false;
  const samples = poi.bioSamplesRemaining ?? 0;
  return (
    <Card>
      <div className={ROW}><CardTitle className="">{formatPoi(poi.kind)}</CardTitle>{isVault ? <Pill tone={intact ? "green" : "warn"}>{intact ? "Still frozen" : "Stripped"}</Pill> : null}</div>
      <div className={MUTED}>{poi.kind !== "bio_vault" ? POI_NOTE[poi.kind] : intact ? `${String(samples)} seed samples are still alive in here. Its power core could save a robot, and would kill them.` : "Somebody took the power core. The seeds are gone."}</div>
    </Card>
  );
}

/** Robots hide each other and what stands beneath them on the map, so each one is also reachable here. */
function RobotsHere(props: { readonly units: readonly UnitView[]; readonly onShowUnit: (unitId: string) => void }): ReactElement | null {
  if (props.units.length === 0) return null;
  return <Card><CardTitle>Here now</CardTitle><Chips>{props.units.map((u) => <Button key={u.unitId} onClick={() => { props.onShowUnit(u.unitId); }}><span className="size-2.5 flex-none rounded-full" style={{ background: u.color }} />{u.callsign}</Button>)}</Chips></Card>;
}

/** Every act leaves a trace here, kind or not: this is the memory of the place. */
function TracesCard(props: { readonly traces: GroundView["traces"] }): ReactElement | null {
  const { traces } = props;
  if (!traces || traces.length === 0) return null;
  return (
    <Card>
      <CardTitle>What happened here</CardTitle>
      {traces.map((t) => <div key={`${t.at}:${t.who}:${t.act}`} className={cn(MUTED, "mt-1.5")}><strong className="text-fg">{t.who}</strong> {humanizeAgentText(t.act)}, {t.at}</div>)}
    </Card>
  );
}

function SurveyedGround(props: { readonly cell: GroundView; readonly units: readonly UnitView[]; readonly isNight: boolean }): ReactElement {
  const { cell, units } = props;
  const cache = Object.entries(cell.groundItems ?? {}); const deposits = cell.depositTags ?? [];
  return (
    <>
      <LandmarkCard cell={cell} />
      {cell.structures.map((st) => <StructureCard key={st.id} st={st} units={units} isNight={props.isNight} />)}
      <Card><CardTitle>Life</CardTitle><Level label="Soil" share={cell.soilHealth} warnBelow={0.35} /><Level label="Plants" share={cell.biomass} /><Level label="Air" share={cell.airPurity} warnBelow={0.45} />
        {cell.territoryNodeId ? <div className={cn(MUTED, "mt-2")}>Worked by <strong>{formatNode(cell.territoryNodeId, units)}</strong></div> : null}
      </Card>
      <TracesCard traces={cell.traces} />
      <PlateList title="Plates left here" plates={cell.plates} />
      {cache.length > 0 ? <Card><CardTitle>Left on the ground</CardTitle><Chips>{cache.map(([m, kg]) => <Pill key={m}><img src={materialSpriteUrl(m)} alt="" width={16} height={16} className="inline-block size-4 object-contain" />{formatMaterial(m)}: {kg} kg</Pill>)}</Chips></Card> : null}
      {deposits.length > 0 ? <Card><CardTitle>Rich in</CardTitle><Chips>{deposits.map((m) => <Pill key={m}><img src={materialSpriteUrl(m)} alt="" width={16} height={16} className="inline-block size-4 object-contain" />{formatMaterial(m)}</Pill>)}</Chips></Card> : null}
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

function AskToLook(props: { readonly own: readonly UnitView[]; readonly onPing: (unitId: string) => void }): ReactElement {
  return <Card><CardTitle>Ask a robot to look here</CardTitle><Chips>{props.own.map((u) => <Button key={u.unitId} onClick={() => { props.onPing(u.unitId); }}><Icon name="ping" size={14} />{u.callsign}</Button>)}</Chips></Card>;
}

export function SitePanel(props: SitePanelProps): ReactElement {
  const { at, cell, terrain, units, own } = props;
  const isNight = dayPartAt(props.epochMin, at) === "Night";
  const head = (
    <>
      <div><strong className="text-f16">{cell ? formatGround(cell) : props.place}</strong>{cell ? <div className={MUTED}>{props.place}</div> : null}<div className={MUTED}>{landLine(terrain, at)}</div><div className={MUTED}>{formatCoords(at.lat, at.lon)}</div></div>
      <CloseButton onClose={props.onClose} />
    </>
  );
  return (
    <SidePanel label="Place" head={head} headClass="flex items-center justify-between gap-2">
      {cell ? <RobotsHere units={units.filter((u) => !u.transit && u.h3Index === cell.h3Index)} onShowUnit={props.onShowUnit} /> : null}
      {cell ? <SurveyedGround cell={cell} units={units} isNight={isNight} /> : <p className={MUTED}>{terrain && !terrain.isLand ? "Nothing on wheels gets here." : "Nobody has surveyed this ground yet."}</p>}
      {own.length > 0 && terrain?.isLand !== false ? <AskToLook own={own} onPing={props.onPing} /> : null}
    </SidePanel>
  );
}
