/**
 * Where things stand inside one cell, so that none hides another: the ruin at the back, buildings
 * at the sides, robots in front. Places are shares of the cell's width on the screen, so zooming in
 * moves things apart. Figures and reasons: docs/engineering/ui-visual-direction.md §2.6.
 */

import type { Canvas2DSink } from "../canvas-port.js";
import { cellKmAt, type LatLon } from "../geo.js";
import type { StructureView } from "../types.js";
import type { ScreenBox } from "./marks.js";

/** From this width on a cell shows pictures instead of pins. */
export const PICTURES_FROM_PX = 60;
/** From this width on a cell has room for everything in it. */
const ROOMY_FROM_PX = 120;

export interface Place {
  readonly x: number;
  readonly y: number;
}

/** One cell as it appears at one spot of the screen. */
export interface CellScale {
  readonly widthPx: number;
  readonly roomy: boolean;
  readonly robotPx: number;
  readonly buildingPx: number;
  readonly ruinPx: number;
  readonly wreckPx: number;
}

export function cellScale(at: LatLon, pxPerKm: number): CellScale {
  const w = cellKmAt(at) * pxPerKm;
  if (w < ROOMY_FROM_PX) return { widthPx: w, roomy: false, robotPx: 46, buildingPx: 46, ruinPx: 24, wreckPx: 26 };
  return { widthPx: w, roomy: true, robotPx: Math.min(150, Math.max(46, w * 0.33)), buildingPx: Math.min(158, w * 0.3), ruinPx: Math.min(92, w * 0.2), wreckPx: Math.min(110, w * 0.25) };
}

export const RUIN_PLACE: Place = { x: 0, y: -0.2 };
export const WRECK_PLACE: Place = { x: 0.3, y: 0.28 };
/** In a small cell the one thing shown stands in the middle. */
export const MIDDLE: Place = { x: 0, y: 0.08 };

export const BUILDING_PLACES: readonly Place[] = [{ x: -0.38, y: 0 }, { x: 0.38, y: 0 }, { x: 0.3, y: 0.24 }, { x: -0.3, y: 0.24 }];

/**
 * The buildings of a cell in the order of their places; those past the last place are only counted. What a robot built
 * goes before the shell it landed in, and the building somebody opened always has a place.
 */
export function buildingsInOrder(structures: readonly StructureView[], openedId: string | null): StructureView[] {
  const standing = structures.filter((st) => st.template !== "landing_pad");
  if (standing.length <= BUILDING_PLACES.length) return standing;
  const inOrder = [...standing.filter((st) => st.template !== "pod_shell"), ...standing.filter((st) => st.template === "pod_shell")];
  const at = inOrder.findIndex((st) => st.id === openedId); const last = BUILDING_PLACES.length - 1;
  const opened = at > last ? inOrder.splice(at, 1) : [];
  inOrder.splice(last, 0, ...opened);
  return inOrder;
}

const ROBOT_PLACES: Readonly<Record<1 | 2 | 3, readonly Place[]>> = {
  1: [{ x: 0, y: 0.18 }],
  2: [{ x: -0.17, y: 0.17 }, { x: 0.11, y: 0.19 }],
  3: [{ x: -0.17, y: 0.15 }, { x: 0.13, y: 0.15 }, { x: -0.02, y: 0.3 }],
};

/** One robot on the ground, and those behind it that have no place of their own. */
export interface Berth<T> {
  readonly robot: T;
  readonly place: Place;
  /** Everybody standing here, in a steady order, the shown robot among them. */
  readonly crew: readonly T[];
}

interface Resident {
  readonly unitId: string;
  readonly isDriving: boolean;
}

/** Up to three robots stand side by side. A larger crew, or a small cell, shows one of them; those driving off are always shown. */
export function berthsFor<T extends Resident>(robots: readonly T[], roomy: boolean, selectedId: string | null): Berth<T>[] {
  const alone = roomy ? ROBOT_PLACES[1][0] ?? MIDDLE : MIDDLE;
  const count = robots.length;
  if (roomy && (count === 1 || count === 2 || count === 3)) return robots.map((robot, i) => ({ robot, place: ROBOT_PLACES[count][i] ?? alone, crew: [robot] }));
  const crew = robots.filter((r) => !r.isDriving);
  const lead = crew.find((r) => r.unitId === selectedId) ?? crew[0];
  const driving = robots.filter((r) => r.isDriving).map((robot) => ({ robot, place: alone, crew: [robot] }));
  return lead ? [{ robot: lead, place: alone, crew }, ...driving] : driving;
}

/** Something standing on the ground, ready to be drawn. */
export interface Thing {
  /** Height on the screen of the point it stands on: what is lower is nearer. */
  readonly depth: number;
  readonly box: ScreenBox;
  readonly isFocus?: boolean;
  readonly draw: (alpha: number) => void;
}

/** The part of a picture that is not empty edge. */
export function pictureBox(x: number, y: number, size: number): ScreenBox {
  return { x: x - size * 0.36, y: y - size * 0.72, w: size * 0.72, h: size * 0.72 };
}

const COVERING_ALPHA = 0.45;
/** Touching an edge is not covering. */
const COVERS_FROM = 0.08;

function coveredShare(under: ScreenBox, over: ScreenBox): number {
  const w = Math.min(under.x + under.w, over.x + over.w) - Math.max(under.x, over.x);
  const h = Math.min(under.y + under.h, over.y + over.h) - Math.max(under.y, over.y);
  return w > 0 && h > 0 ? (w * h) / (under.w * under.h) : 0;
}

/** Back to front, whatever a thing is. What covers the selected robot lets it show through. */
export function drawThings(ctx: Canvas2DSink, things: readonly Thing[]): void {
  const focus = things.find((t) => t.isFocus === true);
  for (const thing of [...things].sort((a, b) => a.depth - b.depth)) {
    const covers = focus !== undefined && thing.depth > focus.depth && coveredShare(focus.box, thing.box) > COVERS_FROM;
    const alpha = covers ? COVERING_ALPHA : 1;
    ctx.save();
    ctx.setAlpha(alpha);
    thing.draw(alpha);
    ctx.restore();
  }
}
