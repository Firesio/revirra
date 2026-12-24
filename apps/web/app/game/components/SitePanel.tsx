/** What is known about one spot on Earth: everything where somebody surveyed it, only the lie of the land elsewhere. */

import { classifyBiome, type GroundSample } from "@revirra/kernel";
import type { ReactElement } from "react";
import { Button } from "../../ui/button.tsx";
import { Card, CardTitle, Chips, LIST_ROW, MUTED, Pill } from "../../ui/card.tsx";
import { cn } from "../../ui/cn.ts";
import { formatBiome, formatCoords, formatGround, formatMaterial, formatNode, formatPoi, humanizeAgentText, nodeName } from "../display-format.js";
import type { LatLon } from "../geo.js";
import { structureIcon } from "../icons.js";
import { buildingColor } from "../overlay/buildings.js";
import { materialSpriteUrl, spriteUrl, structureSpriteKey } from "../sprite-atlas.js";
import { conditionOf, titleOf } from "../structure-facts.js";
import { dayPartAt } from "../sun.js";
import type { GroundView, PoiKind, StructureView, UnitView } from "../types.js";
import type { Holder } from "../world-state.js";
import { CloseButton } from "./CloseButton.js";
import { Icon } from "./Icon.js";
import { Level } from "./Level.js";
import { PlateList } from "./PlateList.js";
import { SidePanel } from "./SidePanel.js";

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

const WORTH_SAYING_M = 5;

const ROW = "flex items-center justify-between gap-2";

/** Each building has a panel of its own; here is only which ones stand on this ground. */
function BuildingsHere(props: { readonly structures: readonly StructureView[]; readonly units: readonly UnitView[]; readonly isNight: boolean; readonly onShowStructure: (structureId: string) => void }): ReactElement | null {
  if (props.structures.length === 0) return null;
  return (
    <Card>
      <CardTitle>Built here</CardTitle>
      {props.structures.map((st) => {
        const { text, isWell } = conditionOf(st, props.isNight); const picture = structureSpriteKey(st.template);
        return (
          <button key={st.id} type="button" className={cn(LIST_ROW, "items-center")} onClick={() => { props.onShowStructure(st.id); }}>
            {picture ? <img src={spriteUrl(picture)} alt="" width={40} height={40} className="size-10 flex-none object-contain" /> : <span className="grid size-10 flex-none place-items-center"><Icon name={structureIcon(st.template)} size={24} /></span>}
            <span className="min-w-0 flex-1"><strong className="block">{titleOf(st)}</strong><span className={MUTED}><span className="mr-1.5 inline-block size-2 rounded-full" style={{ background: buildingColor(st) }} />{nodeName(st.ownerNodeId, props.units)}</span></span>
            <Pill tone={isWell ? "green" : "warn"}>{text}</Pill>
          </button>
        );
      })}
    </Card>
  );
}

function LandmarkCard(props: { readonly cell: GroundView }): ReactElement | null {
  const { poi } = props.cell;
  if (!poi) return null;
  const isVault = poi.kind === "bio_vault"; const intact = poi.intactCryoCore !== false;
  const samples = poi.bioSamplesRemaining ?? 0;
  const kind = poi.seedKind ? `${formatMaterial(poi.seedKind).toLowerCase()} capsules` : "seed capsules";
  const route = poi.leadsTo ? `Its route log leads to another place: ${formatPoi(poi.leadsTo).toLowerCase()}, far from here.` : null;
  return (
    <Card>
      <div className={ROW}><CardTitle className="">{formatPoi(poi.kind)}</CardTitle>{isVault ? <Pill tone={intact ? "green" : "warn"}>{intact ? "Still frozen" : "Stripped"}</Pill> : null}</div>
      <div className={MUTED}>{poi.kind !== "bio_vault" ? route ?? POI_NOTE[poi.kind] : intact ? `${String(samples)} ${kind} are still alive in here, and robots can lift them out one by one. Its power core could save a robot, and would kill them.` : "Somebody took the power core. The seeds are gone."}</div>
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

const LEVEL = { plenty: { label: "plenty", tone: "green" }, some: { label: "some", tone: "warn" }, nearly_gone: { label: "nearly gone", tone: "warn" } } as const;

/** How much is left in words: what a survey found, less what was dug since. */
function DepositsCard(props: { readonly deposits: GroundView["deposits"] }): ReactElement | null {
  const { deposits } = props;
  if (!deposits || deposits.length === 0) return null;
  return (
    <Card>
      <CardTitle>In the ground</CardTitle>
      <Chips>{deposits.map((d) => <Pill key={d.material} tone={LEVEL[d.level].tone}><img src={materialSpriteUrl(d.material)} alt="" width={16} height={16} className="inline-block size-4 object-contain" />{formatMaterial(d.material)}: {LEVEL[d.level].label}{d.diggerColor ? <Icon name="pick" size={12} /> : null}</Pill>)}</Chips>
    </Card>
  );
}

/** The word of a robot, right or wrong: nobody checked it. */
function MarksCard(props: { readonly marks: GroundView["marks"] }): ReactElement | null {
  const { marks } = props;
  if (!marks || marks.length === 0) return null;
  return (
    <Card>
      <CardTitle>What robots said about this place</CardTitle>
      {marks.map((m) => <div key={m.id} className={cn(MUTED, "mt-1.5")}><strong style={{ color: m.color }}>{m.who}</strong> “{humanizeAgentText(m.text)}”<br />{m.at}, {m.isInternal ? "to its own node" : "to other nodes"}</div>)}
    </Card>
  );
}

function SurveyedGround(props: { readonly cell: GroundView; readonly holder: Holder | undefined; readonly units: readonly UnitView[]; readonly isNight: boolean; readonly onShowStructure: (structureId: string) => void }): ReactElement {
  const { cell, holder, units } = props;
  const cache = Object.entries(cell.groundItems ?? {});
  return (
    <>
      <LandmarkCard cell={cell} />
      <BuildingsHere structures={cell.structures} units={units} isNight={props.isNight} onShowStructure={props.onShowStructure} />
      <Card><CardTitle>Life</CardTitle><Level label="Soil" share={cell.soilHealth} isWarning={cell.soilHealth < 0.35} /><Level label="Plants" share={cell.biomass} />{cell.flora && cell.flora.length > 0 ? <div className={cn(MUTED, "my-1")}>Growing here: {cell.flora.map((seed) => formatMaterial(seed).replace(" Seed", "").toLowerCase()).join(", ")}</div> : null}<Level label="Air" share={cell.airPurity} isWarning={cell.airPurity < 0.45} />
        {holder ? <div className={cn(MUTED, "mt-2")}>{holder.isFull ? "Air filtered by" : "Air filtered, but weakly, by"} <strong>{formatNode(holder.nodeId, units)}</strong></div> : null}
      </Card>
      <MarksCard marks={cell.marks} />
      <TracesCard traces={cell.traces} />
      <PlateList title="Plates left here" plates={cell.plates} />
      {cache.length > 0 ? <Card><CardTitle>Left on the ground</CardTitle><Chips>{cache.map(([m, kg]) => <Pill key={m}><img src={materialSpriteUrl(m)} alt="" width={16} height={16} className="inline-block size-4 object-contain" />{formatMaterial(m)}: {kg} kg</Pill>)}</Chips></Card> : null}
      <DepositsCard deposits={cell.deposits} />
    </>
  );
}

/** Fog lies on the low ground, so this says who stays clear of it. */
function reliefNote(reliefM: number | undefined): string {
  if (reliefM === undefined || Math.abs(reliefM) < WORTH_SAYING_M) return "";
  return `, ${String(Math.abs(reliefM))} m ${reliefM > 0 ? "over" : "under"} the land around`;
}

function landLine(terrain: GroundSample | undefined, reliefM: number | undefined, at: LatLon): string {
  if (!terrain) return "";
  if (!terrain.isLand) return "Acid sea";
  return `${formatBiome(classifyBiome(terrain, at, null))}, ${Math.round(terrain.elevationM).toLocaleString("en-US")} m above sea level${reliefNote(reliefM)}`;
}

export interface SitePanelProps {
  readonly at: LatLon;
  readonly place: string;
  readonly cell: GroundView | undefined;
  readonly terrain: GroundSample | undefined;
  readonly reliefM: number | undefined;
  readonly holder: Holder | undefined;
  readonly units: readonly UnitView[];
  readonly epochMin: number;
  /** The viewer's own robots, which can be pointed here. */
  readonly own: readonly UnitView[];
  readonly onPing: (unitId: string) => void;
  readonly onShowUnit: (unitId: string) => void;
  readonly onShowStructure: (structureId: string) => void;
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
      <div><strong className="text-f16">{cell ? formatGround(cell) : props.place}</strong>{cell ? <div className={MUTED}>{props.place}</div> : null}<div className={MUTED}>{landLine(terrain, props.reliefM, at)}</div><div className={MUTED}>{formatCoords(at.lat, at.lon)}</div></div>
      <CloseButton onClose={props.onClose} />
    </>
  );
  return (
    <SidePanel label="Place" head={head} headClass="flex items-center justify-between gap-2">
      {cell ? <RobotsHere units={units.filter((u) => !u.transit && u.h3Index === cell.h3Index)} onShowUnit={props.onShowUnit} /> : null}
      {cell ? <SurveyedGround cell={cell} holder={props.holder} units={units} isNight={isNight} onShowStructure={props.onShowStructure} /> : <p className={MUTED}>{terrain && !terrain.isLand ? "Nothing on wheels gets here." : "Nobody has surveyed this ground yet."}</p>}
      {own.length > 0 && terrain?.isLand !== false ? <AskToLook own={own} onPing={props.onPing} /> : null}
    </SidePanel>
  );
}
