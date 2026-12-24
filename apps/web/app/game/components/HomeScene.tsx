/** The picture of a home: what stands there, who is about, and how it looked when the owner left. */

import { useState, type CSSProperties, type ReactElement } from "react";
import { Button } from "../../ui/button.tsx";
import { cn } from "../../ui/cn.ts";
import type { Option } from "../../ui/segmented.ts";
import { ToggleGroup } from "../../ui/toggle-group.tsx";
import { formatStructure } from "../display-format.js";
import { hasChanged, type HomeTime, kmFromHome, placeBuildings, type Placed, placeRobots, type Spot } from "../home-scene.js";
import { shapeOf } from "../overlay/buildings.js";
import { spriteUrl, structureSpriteKey, unitSpriteKey } from "../sprite-atlas.js";
import type { HomeBuildingView, UnitView } from "../types.js";
import { resolveUnitStatus } from "../unit-status-badge.js";
import { HomeWords } from "./HomeWords.js";
import type { Moves } from "./use-moves.js";

const TIMES: readonly Option<HomeTime>[] = [{ id: "then", label: "When you left" }, { id: "now", label: "Now" }];

const styleOf = (at: Spot): CSSProperties => ({ left: `${String(at.x)}%`, bottom: `${String(at.bottom)}%`, width: `clamp(58px, ${String(at.width)}%, 190px)` });

/** Ground on which a home stands: the sky above it holds the headline. */
function Hills(): ReactElement {
  return (
    <svg aria-hidden="true" viewBox="0 80 1200 380" preserveAspectRatio="none" className="absolute bottom-0 left-0 block h-[430px] w-full phone:h-[290px]">
      <path d="M0 150 L120 118 L260 146 L420 92 L560 132 L700 104 L880 148 L1040 108 L1200 138 L1200 460 L0 460 Z" fill="#33363a" />
      <path d="M0 196 L170 164 L330 192 L540 158 L760 190 L960 160 L1200 188 L1200 460 L0 460 Z" fill="#54402f" />
      <path d="M0 232 L240 212 L520 230 L820 210 L1200 228 L1200 460 L0 460 Z" fill="#6b4d36" />
      <path d="M0 352 L300 338 L640 356 L940 340 L1200 352 L1200 460 L0 460 Z" fill="#5c412e" />
    </svg>
  );
}

/** The plate it stands on, in the owner's colour once it is picked. */
function Plate(props: { readonly building: HomeBuildingView; readonly color: string }): ReactElement {
  const { foot, width } = shapeOf(props.building.template);
  const w = width * 112;
  return <span aria-hidden="true" className="absolute left-1/2 -translate-1/2 rounded-[50%] border-2 bg-[rgba(9,12,18,0.55)]" style={{ top: `${String(foot * 100)}%`, width: `${String(w)}%`, height: `${String(w * 0.46)}%`, borderColor: props.color }} />;
}

function Building(props: { readonly at: Placed<HomeBuildingView>; readonly color: string; readonly isPicked: boolean; readonly onPick: () => void }): ReactElement {
  const { item } = props.at;
  const sprite = structureSpriteKey(item.template);
  return (
    <button type="button" className="absolute min-h-11 -translate-x-1/2 cursor-pointer" style={styleOf(props.at)} aria-label={formatStructure(item.template)} aria-pressed={props.isPicked} onClick={props.onPick}>
      {props.isPicked ? <Plate building={item} color={props.color} /> : null}
      {sprite ? <img src={spriteUrl(sprite)} alt="" width={256} height={256} className={cn("relative block h-auto w-full", item.status === "IN_PROGRESS" && "opacity-55", item.status === "FAULTED" && !item.isGone && "grayscale")} /> : null}
    </button>
  );
}

/** On a phone a crowd goes by the letters that tell them apart: `BRANNOCK-S` is `S`. */
function Robot(props: { readonly at: Placed<UnitView>; readonly isCrowded: boolean; readonly awayKm: number | undefined; readonly onPick: () => void }): ReactElement {
  const { item } = props.at;
  const status = resolveUnitStatus(item).label;
  const own = item.callsign.lastIndexOf("-") + 1;
  return (
    <button type="button" className="absolute flex -translate-x-1/2 cursor-pointer flex-col items-center text-center" style={styleOf(props.at)} aria-label={`Show ${item.callsign} on the map`} onClick={props.onPick}>
      <img src={spriteUrl(unitSpriteKey(item.loadout))} alt="" width={256} height={256} className="block h-auto w-full" />
      <span className="-mt-[14%] text-f13 leading-tight font-bold whitespace-nowrap phone:text-f12"><span className={cn(props.isCrowded && "phone:hidden")}>{item.callsign.slice(0, own)}</span>{item.callsign.slice(own)}</span>
      <span className="text-f13 leading-tight whitespace-nowrap text-[#dbc9ba] phone:text-f12">{props.awayKm === undefined ? status : `${String(props.awayKm)} km away`}</span>
    </button>
  );
}

function historyOf(b: HomeBuildingView): string {
  if (b.isGone) return "It no longer stands.";
  if (b.status === "IN_PROGRESS") return "Not finished yet.";
  const state = b.status === "FAULTED" ? " It is broken." : "";
  if (b.builtBy && b.builtAt) return `${b.builtBy} built it, ${b.builtAt}.${state}`;
  return `${b.template === "pod_shell" ? "It came down with your robots." : "Nobody wrote down who built it."}${state}`;
}

function Caption(props: { readonly building: HomeBuildingView | undefined; readonly moves: Moves }): ReactElement {
  const { building: b } = props;
  if (!b) return <p className="text-[#a3b1c4]">Nothing stood here yet.</p>;
  return (
    <div className="flex flex-1 basis-[420px] flex-wrap items-center gap-x-4 gap-y-2 phone:basis-full" aria-live="polite">
      <div className="min-w-0 flex-1 basis-[240px]"><p><strong>{formatStructure(b.template)}</strong> <span className="text-[#cbd5e1]">{historyOf(b)}</span></p>{b.words ? <HomeWords words={b.words} /> : null}</div>
      {b.isGone ? null : <Button onClick={() => { props.moves.showStructure(b.structureId, { lat: b.lat, lon: b.lon }); }}>Show on the map</Button>}
    </div>
  );
}

export interface HomeSceneProps {
  /** The owner was here before, so there is a then to compare with. */
  readonly hasBefore: boolean;
  readonly buildings: readonly HomeBuildingView[];
  readonly units: readonly UnitView[];
  readonly color: string;
  readonly moves: Moves;
  /** Stands in the sky above the home. */
  readonly children: ReactElement;
}

export function HomeScene(props: HomeSceneProps): ReactElement {
  const { buildings, units, moves } = props;
  const [time, setTime] = useState<HomeTime>("now");
  const [pickedId, setPickedId] = useState<string | null>(null);
  const row = placeBuildings(buildings, time);
  const robots = placeRobots(units);
  const standing = row.placed.map((p) => p.item);
  const picked = standing.find((b) => b.structureId === pickedId) ?? standing.find((b) => b.isNew && b.words) ?? standing.find((b) => b.template !== "pod_shell") ?? standing[0];
  return (
    <>
      <section aria-label="Your home" className="relative overflow-hidden bg-[#202a35]">
        <Hills />
        {props.children}
        <div className="relative mx-auto h-[400px] max-w-[1200px] phone:h-[270px]">
          {row.placed.map((at) => <Building key={at.item.structureId} at={at} color={props.color} isPicked={at.item === picked} onPick={() => { setPickedId(at.item.structureId); }} />)}
          {robots.placed.map((at) => <Robot key={at.item.unitId} at={at} isCrowded={units.length > 2} awayKm={kmFromHome(at.item, buildings)} onPick={() => { moves.showUnit(at.item.unitId); }} />)}
        </div>
      </section>
      {buildings.length > 0 ? (
        <section aria-label="What stands there" className="mx-auto flex max-w-[1200px] flex-wrap items-center gap-x-6 gap-y-3.5 px-10 pt-5 phone:px-5 phone:pt-4">
          {props.hasBefore && hasChanged(buildings) ? <ToggleGroup label="Which time" options={TIMES} value={time} onChange={setTime} className="min-w-[230px]" /> : null}
          <Caption building={picked} moves={moves} />
          {row.more > 0 ? <p className="text-f14 text-muted">And {row.more} more on the map.</p> : null}
        </section>
      ) : null}
    </>
  );
}
