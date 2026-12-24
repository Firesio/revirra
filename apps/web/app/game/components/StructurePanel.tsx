/** One building somebody opened: how it is doing, what its gauges say, how far it works and whose it is. */

import type { ReactElement } from "react";
import { Button } from "../../ui/button.tsx";
import { Card, CardTitle, Chips, MUTED, Pill } from "../../ui/card.tsx";
import { cn } from "../../ui/cn.ts";
import { buildingColor } from "../overlay/buildings.js";
import { formatGround, formatNode, humanizeAgentText, nodeName } from "../display-format.js";
import { clockAt, dayNumber } from "../heading.js";
import { conditionOf, type Gauge, gaugesOf, joinedWith, reachText, REACH_RGB, STRUCTURE_NOTE, titleOf } from "../structure-facts.js";
import { dayPartAt } from "../sun.js";
import type { GroundView, ReachView, StructureDetail, StructureView, UnitView, WorldView } from "../types.js";
import type { GroundMap } from "../world-state.js";
import { BuildingPortrait } from "./BuildingPortrait.js";
import { CloseButton } from "./CloseButton.js";
import { Icon } from "./Icon.js";
import { Level } from "./Level.js";
import { PlateList } from "./PlateList.js";
import { SidePanel } from "./SidePanel.js";

const WORN_BELOW = 0.6;

export interface StructurePanelProps {
  readonly structureId: string;
  readonly cell: GroundView;
  readonly place: string;
  readonly detail: StructureDetail | null;
  readonly world: WorldView;
  readonly ground: GroundMap;
  readonly isStill: boolean;
  /** Goes far enough out that a circle this wide is in the picture. */
  readonly onShowReach: (radiusKm: number) => void;
  readonly onShowUnit: (unitId: string) => void;
  readonly onShowGround: () => void;
  readonly onShowStructure: (structureId: string, cell: GroundView) => void;
  readonly onClose: () => void;
}

function Figure({ gauge }: { readonly gauge: Gauge }): ReactElement {
  return (
    <div className="flex min-w-[104px] flex-1 flex-col gap-0.5 rounded-[7px] border border-edge bg-[rgba(8,12,18,0.7)] px-2.5 py-2">
      <span className={cn(MUTED, "flex items-center gap-1.5")}><Icon name={gauge.icon} size={13} />{gauge.label}</span>
      <strong className="text-f16">{gauge.value}</strong>
    </div>
  );
}

function GaugesCard({ st, detail }: { readonly st: StructureView; readonly detail: StructureDetail | null }): ReactElement {
  const gauges = gaugesOf(detail?.readings ?? []);
  const numbers = gauges.filter((g) => g.pct === undefined); const bars = gauges.filter((g) => g.pct !== undefined);
  return (
    <Card>
      <CardTitle>Right now</CardTitle>
      {numbers.length > 0 ? <div className="flex flex-wrap gap-1.5">{numbers.map((g) => <Figure key={g.label} gauge={g} />)}</div> : null}
      {bars.map((g) => <Level key={g.label} label={g.label} share={(g.pct ?? 0) / 100} text={g.value} isWarning={g.isBad === true} />)}
      {st.status === "IN_PROGRESS" ? <Level label="Built" share={st.progressPct / 100} /> : <Level label="Condition" share={st.integrityPct / 100} isWarning={st.integrityPct / 100 < WORN_BELOW} />}
    </Card>
  );
}

function ReachCard({ reaches, onShowReach }: { readonly reaches: readonly ReachView[]; readonly onShowReach: (radiusKm: number) => void }): ReactElement | null {
  const lines = reaches.flatMap((reach) => { const text = reachText(reach); return text ? [{ text, rgb: REACH_RGB[reach.kind] }] : []; });
  if (lines.length === 0) return null;
  const widestKm = Math.max(0, ...reaches.map((reach) => reach.radiusKm ?? 0));
  return (
    <Card>
      <CardTitle>How far it works</CardTitle>
      {lines.map(({ text, rgb }) => <div key={text} className={cn(MUTED, "mt-1 flex items-center gap-2")}><span className="size-2.5 flex-none rounded-full" style={{ background: `rgb(${rgb})`, boxShadow: `0 0 8px rgb(${rgb})` }} />{text}</div>)}
      {widestKm > 0 ? <Chips className="mt-2"><Button onClick={() => { onShowReach(widestKm); }}><Icon name="search" size={14} />See all of it on the map</Button></Chips> : null}
    </Card>
  );
}

function OwnerCard({ st, units, onShowUnit }: { readonly st: StructureView; readonly units: readonly UnitView[]; readonly onShowUnit: (unitId: string) => void }): ReactElement {
  const builder = units.find((u) => u.unitId === st.ownerUnitId);
  return (
    <Card>
      <CardTitle>Whose it is</CardTitle>
      <div className={MUTED}><strong style={{ color: buildingColor(st) }}>{nodeName(st.ownerNodeId, units)}</strong>, {formatNode(st.ownerNodeId, units)}</div>
      {st.builtAtMin === undefined ? null : <div className={MUTED}>Finished on day {dayNumber(st.builtAtMin)} at {clockAt(st.builtAtMin)}</div>}
      {st.gridTag ? <div className={MUTED}>Part of <strong>{st.gridTag}</strong></div> : null}
      <div className={MUTED}>{st.isLocked ? "Locked" : "Not locked"}{st.allowedNodes.length > 0 ? `, open to ${st.allowedNodes.map((n) => nodeName(n, units)).join(", ")}` : ""}</div>
      {builder ? <Chips className="mt-2"><Button onClick={() => { onShowUnit(builder.unitId); }}><span className="size-2.5 flex-none rounded-full" style={{ background: builder.color }} />Built by {builder.callsign}</Button></Chips> : <div className={MUTED}>Its builder is no longer here</div>}
    </Card>
  );
}

function JoinedCard({ structureId, world, ground, onShowStructure }: StructurePanelProps): ReactElement | null {
  const joined = joinedWith(structureId, world.wires, ground, world.units);
  if (joined.length === 0) return null;
  return <Card><CardTitle>Joined with</CardTitle><Chips>{joined.map(({ st, cell, owner }) => <Button key={st.id} onClick={() => { onShowStructure(st.id, cell); }}><span className="size-2.5 flex-none rounded-full" style={{ background: buildingColor(st) }} />{titleOf(st)}, {owner}</Button>)}</Chips></Card>;
}

function OffersCard({ detail, units }: { readonly detail: StructureDetail | null; readonly units: readonly UnitView[] }): ReactElement | null {
  if (!detail || detail.offers.length === 0) return null;
  return (
    <Card>
      <CardTitle>On offer here</CardTitle>
      {detail.offers.map((o) => <div key={o.offerId} className="mt-1"><strong>{humanizeAgentText(o.gives)}</strong> <span className={MUTED}>for</span> <strong>{humanizeAgentText(o.wants)}</strong><div className={MUTED}>from {nodeName(o.sellerNodeId, units)}</div></div>)}
    </Card>
  );
}

function Gone({ onShowGround, onClose }: StructurePanelProps): ReactElement {
  return (
    <SidePanel label="Building" head={<><strong className="text-f16">It is not here any more</strong><CloseButton onClose={onClose} /></>} headClass="flex items-center justify-between gap-2">
      <p className={MUTED}>This building was taken apart, or time took it.</p>
      <Chips className="mt-2"><Button onClick={onShowGround}><Icon name="hex" size={14} />See the ground here</Button></Chips>
    </SidePanel>
  );
}

export function StructurePanel(props: StructurePanelProps): ReactElement {
  const { cell, world, detail } = props;
  const st = cell.structures.find((s) => s.id === props.structureId);
  if (!st) return <Gone {...props} />;
  const { text, isWell } = conditionOf(st, dayPartAt(world.epochMin, cell) === "Night");
  const plates = (cell.plates ?? []).filter((p) => p.structureId === st.id);
  const head = <><div><strong className="text-f16">{titleOf(st)}</strong><div className={MUTED}>{formatGround(cell)}, {props.place}</div></div><CloseButton onClose={props.onClose} /></>;
  return (
    <SidePanel label="Building" head={head} headClass="flex items-center justify-between gap-2">
      <BuildingPortrait key={st.id} st={st} epochMin={world.epochMin} isStill={props.isStill} />
      <Card><Pill tone={isWell ? "green" : "warn"}>{text}</Pill><div className={cn(MUTED, "mt-1.5")}>{STRUCTURE_NOTE[st.template]}</div></Card>
      <GaugesCard st={st} detail={detail} />
      <OffersCard detail={detail} units={world.units} />
      <ReachCard reaches={detail?.reaches ?? []} onShowReach={props.onShowReach} />
      <JoinedCard {...props} />
      <OwnerCard st={st} units={world.units} onShowUnit={props.onShowUnit} />
      <PlateList title="Plates kept in it" plates={plates} />
      <Chips><Button onClick={props.onShowGround}><Icon name="hex" size={14} />{cell.structures.length > 1 ? `The ground and ${String(cell.structures.length - 1)} more here` : "The ground here"}</Button></Chips>
    </SidePanel>
  );
}
