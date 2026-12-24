/** Ground under a filter field, the borders between what each node filters, and the outline of every charted cell for those who want it. */

import { project, type View } from "../camera.js";
import { cellKmAt, type LatLon, RAD, wrapLon } from "../geo.js";
import type { MapScene } from "../scene.js";
import type { GroundView } from "../types.js";
import { type GroundMap, holdersOf } from "../world-state.js";
import type { Frame } from "./marks.js";

const KM_PER_DEG = 111.2;
/** Neighbours in the grid stand between 1.9 and 3 km apart, wherever on Earth. */
const NEIGHBOUR_KM = 3.05;
const BUCKET_DEG = 0.05;
const FIELD_ALPHA = { full: 0.15, weak: 0.05 } as const;

/** The six corners of a cell in order; side `i` runs from corner `i` to the next one. */
export interface CellShape {
  readonly h3Index: string;
  readonly corners: readonly LatLon[];
  /** The charted cell beyond each side. */
  readonly beyond: readonly (string | undefined)[];
}

type Side = readonly [LatLon, LatLon];

const bucketOf = (lat: number, lon: number): string => `${String(Math.floor(lat / BUCKET_DEG))}:${String(Math.floor(lon / BUCKET_DEG))}`;

/** Offsets in kilometres to the charted neighbours of a cell. */
function neighboursOf(cell: GroundView, buckets: ReadonlyMap<string, GroundView[]>): { x: number; y: number; cell: GroundView }[] {
  const cosLat = Math.max(0.05, Math.cos(cell.lat * RAD));
  const wide = Math.ceil(NEIGHBOUR_KM / KM_PER_DEG / cosLat / BUCKET_DEG);
  const out: { x: number; y: number; cell: GroundView }[] = [];
  for (let r = -1; r <= 1; r += 1) {
    for (let c = -wide; c <= wide; c += 1) {
      for (const other of buckets.get(bucketOf(cell.lat + r * BUCKET_DEG, cell.lon + c * BUCKET_DEG)) ?? []) {
        const x = wrapLon(other.lon - cell.lon) * cosLat * KM_PER_DEG; const y = (other.lat - cell.lat) * KM_PER_DEG;
        if (other !== cell && Math.hypot(x, y) < NEIGHBOUR_KM) out.push({ x, y, cell: other });
      }
    }
  }
  return out;
}

interface Flat {
  readonly x: number;
  readonly y: number;
}

/** The third corner of the even triangle over `a`, on the side `turn` points to. */
function guessBeside(a: Flat, turn: number): Flat {
  const angle = Math.atan2(a.y, a.x) + turn; const reach = Math.hypot(a.x, a.y);
  return { x: Math.cos(angle) * reach, y: Math.sin(angle) * reach };
}

function straightOn(angle: number, reach: number): Flat {
  return { x: Math.cos(angle) * reach, y: Math.sin(angle) * reach };
}

/**
 * The outline of a cell. A corner lies in the middle of the three cells that meet there, so
 * neighbours agree on it and borders close. An uncharted neighbour is placed beside a charted one.
 */
function shapeOf(cell: GroundView, buckets: ReadonlyMap<string, GroundView[]>): CellShape[] {
  const known = neighboursOf(cell, buckets);
  const [first] = known;
  if (!first) return [];
  const turn = Math.atan2(first.y, first.x); const cosLat = Math.max(0.05, Math.cos(cell.lat * RAD));
  const around = [0, 1, 2, 3, 4, 5].map((i) => known.find((n) => Math.cos(Math.atan2(n.y, n.x) - turn - (i * Math.PI) / 3) > 0.9));
  /** Between side `i - 1` and side `i`. */
  const corner = (i: number): LatLon => {
    const before = around[(i + 5) % 6]; const after = around[i % 6];
    const a = before ?? (after ? guessBeside(after, -Math.PI / 3) : straightOn(turn + ((i - 1) * Math.PI) / 3, cellKmAt(cell)));
    const b = after ?? guessBeside(a, Math.PI / 3);
    return { lat: cell.lat + (a.y + b.y) / 3 / KM_PER_DEG, lon: cell.lon + (a.x + b.x) / 3 / (KM_PER_DEG * cosLat) };
  };
  return [{ h3Index: cell.h3Index, corners: around.map((_, i) => corner(i)), beyond: around.map((n) => n?.cell.h3Index) }];
}

const CACHE = new WeakMap<GroundMap, readonly CellShape[]>();

/** Worked out once for each new set of ground. */
export function shapesOf(ground: GroundMap): readonly CellShape[] {
  const cached = CACHE.get(ground);
  if (cached) return cached;
  const buckets = new Map<string, GroundView[]>();
  for (const cell of ground.values()) {
    const key = bucketOf(cell.lat, cell.lon);
    const held = buckets.get(key);
    if (held) held.push(cell); else buckets.set(key, [cell]);
  }
  const shapes = [...ground.values()].flatMap((cell) => shapeOf(cell, buckets));
  CACHE.set(ground, shapes);
  return shapes;
}

/** Sides of a cell, or only those with something else beyond them. */
export function sidesOf({ corners, beyond }: CellShape, isWanted: (beyond: string | undefined) => boolean = () => true): Side[] {
  return corners.flatMap((a, i) => {
    const b = corners[(i + 1) % corners.length];
    return b && isWanted(beyond[i]) ? [[a, b] as const] : [];
  });
}

export function strokeSides(frame: Frame, view: View, sides: readonly Side[]): void {
  const { ctx } = frame;
  ctx.beginPath();
  for (const [a, b] of sides) {
    const p = project(view, a);
    if (!isNearPage(frame, p)) continue;
    const q = project(view, b);
    ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y);
  }
  ctx.stroke();
}

const isNearPage = ({ width, height }: Frame, p: ReturnType<typeof project>): boolean => p.visible && p.x > -60 && p.x < width + 60 && p.y > -60 && p.y < height + 60;

/** A breath of the holder's colour over the ground its fields clean. */
export function fillShapes(frame: Frame, view: View, shapes: readonly CellShape[], color: string, alpha: number): void {
  const { ctx } = frame;
  ctx.save(); ctx.setAlpha(alpha); ctx.setFill(color); ctx.beginPath();
  for (const { corners } of shapes) {
    const points = corners.map((at) => project(view, at));
    if (!points.some((p) => isNearPage(frame, p)) || points.some((p) => !p.visible)) continue;
    points.forEach((p, i) => { if (i === 0) ctx.moveTo(p.x, p.y); else ctx.lineTo(p.x, p.y); });
    ctx.closePath();
  }
  ctx.fill(); ctx.restore();
}

function drawTerritory(frame: Frame, view: View, scene: MapScene, near: readonly CellShape[]): void {
  const holders = holdersOf(scene.world.territories);
  for (const { nodeId, color } of scene.world.territories) {
    const own = near.filter((shape) => holders.get(shape.h3Index)?.nodeId === nodeId);
    fillShapes(frame, view, own.filter((shape) => holders.get(shape.h3Index)?.isFull), color, FIELD_ALPHA.full);
    fillShapes(frame, view, own.filter((shape) => holders.get(shape.h3Index)?.isFull === false), color, FIELD_ALPHA.weak);
    const border = own.flatMap((shape) => sidesOf(shape, (h3) => h3 === undefined || holders.get(h3)?.nodeId !== nodeId));
    frame.ctx.setStroke("rgba(4, 6, 9, 0.5)", 4.5); strokeSides(frame, view, border);
    frame.ctx.setStroke(color, 2); strokeSides(frame, view, border);
  }
}

export function drawOutlines(frame: Frame, view: View, scene: MapScene): void {
  if (!scene.showCells && !scene.showTerritory) return;
  const reach = (view.kmPerPx * Math.hypot(view.width, view.height)) / KM_PER_DEG;
  const cosLat = Math.max(0.05, Math.cos(view.camera.lat * RAD));
  const near = shapesOf(scene.ground).filter(({ corners: [a] }) => a && Math.abs(a.lat - view.camera.lat) < reach && Math.abs(wrapLon(a.lon - view.camera.lon)) * cosLat < reach);
  if (scene.showCells) { frame.ctx.setStroke("rgba(226, 214, 196, 0.2)", 1); strokeSides(frame, view, near.flatMap((shape) => sidesOf(shape))); }
  if (scene.showTerritory) drawTerritory(frame, view, scene, near);
}
