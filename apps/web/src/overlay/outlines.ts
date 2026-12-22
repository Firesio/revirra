/** Borders of claimed ground, and the outline of every charted cell for those who want it. */

import { project, type View } from "../camera.js";
import { type LatLon, RAD, wrapLon } from "../geo.js";
import type { MapScene } from "../scene.js";
import type { GroundView } from "../types.js";
import type { GroundMap } from "../world-state.js";
import type { Frame } from "./marks.js";

const KM_PER_DEG = 111.2;
/** Neighbours in the grid stand between 1.9 and 3 km apart, wherever on Earth. */
const NEIGHBOUR_KM = 3.05;
/** The usual distance to the next cell. */
const NEXT_KM = 2.4;
const BUCKET_DEG = 0.05;

interface Edge {
  readonly a: LatLon;
  readonly b: LatLon;
  /** Set where claimed ground ends. */
  readonly color?: string;
}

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

function straightOn(angle: number): Flat {
  return { x: Math.cos(angle) * NEXT_KM, y: Math.sin(angle) * NEXT_KM };
}

/**
 * The six sides of a cell. A corner lies in the middle of the three cells that meet there, so
 * neighbours agree on it and borders close. An uncharted neighbour is placed beside a charted one.
 */
function cellEdges(cell: GroundView, buckets: ReadonlyMap<string, GroundView[]>): Edge[] {
  const known = neighboursOf(cell, buckets);
  const [first] = known;
  if (!first) return [];
  const turn = Math.atan2(first.y, first.x); const cosLat = Math.max(0.05, Math.cos(cell.lat * RAD));
  const around = [0, 1, 2, 3, 4, 5].map((i) => known.find((n) => Math.cos(Math.atan2(n.y, n.x) - turn - (i * Math.PI) / 3) > 0.9));
  /** Between side `i - 1` and side `i`. */
  const corner = (i: number): LatLon => {
    const before = around[(i + 5) % 6]; const after = around[i % 6];
    const a = before ?? (after ? guessBeside(after, -Math.PI / 3) : straightOn(turn + ((i - 1) * Math.PI) / 3));
    const b = after ?? guessBeside(a, Math.PI / 3);
    return { lat: cell.lat + (a.y + b.y) / 3 / KM_PER_DEG, lon: cell.lon + (a.x + b.x) / 3 / (KM_PER_DEG * cosLat) };
  };
  return around.map((beyond, i) => {
    const isBorder = cell.territoryColor !== undefined && beyond?.cell.territoryColor !== cell.territoryColor;
    return { a: corner(i), b: corner(i + 1), ...(isBorder ? { color: cell.territoryColor } : {}) };
  });
}

const CACHE = new WeakMap<GroundMap, readonly Edge[]>();

/** Worked out once for each new set of ground. */
export function edgesOf(ground: GroundMap): readonly Edge[] {
  const cached = CACHE.get(ground);
  if (cached) return cached;
  const buckets = new Map<string, GroundView[]>();
  for (const cell of ground.values()) {
    const key = bucketOf(cell.lat, cell.lon);
    const held = buckets.get(key);
    if (held) held.push(cell); else buckets.set(key, [cell]);
  }
  const edges = [...ground.values()].flatMap((cell) => cellEdges(cell, buckets));
  CACHE.set(ground, edges);
  return edges;
}

function strokeEdges(frame: Frame, view: View, edges: readonly Edge[]): void {
  const { ctx, width, height } = frame;
  ctx.beginPath();
  for (const { a, b } of edges) {
    const p = project(view, a);
    if (!p.visible || p.x < -60 || p.x > width + 60 || p.y < -60 || p.y > height + 60) continue;
    const q = project(view, b);
    ctx.moveTo(p.x, p.y); ctx.lineTo(q.x, q.y);
  }
  ctx.stroke();
}

export function drawOutlines(frame: Frame, view: View, scene: MapScene): void {
  if (!scene.showCells && !scene.showTerritory) return;
  const reach = (view.kmPerPx * Math.hypot(view.width, view.height)) / KM_PER_DEG;
  const cosLat = Math.max(0.05, Math.cos(view.camera.lat * RAD));
  const near = edgesOf(scene.ground).filter(({ a }) => Math.abs(a.lat - view.camera.lat) < reach && Math.abs(wrapLon(a.lon - view.camera.lon)) * cosLat < reach);
  if (scene.showCells) { frame.ctx.setStroke("rgba(226, 214, 196, 0.2)", 1); strokeEdges(frame, view, near); }
  if (!scene.showTerritory) return;
  for (const color of new Set(near.flatMap((e) => e.color ?? []))) {
    const border = near.filter((e) => e.color === color);
    frame.ctx.setStroke("rgba(4, 6, 9, 0.5)", 4.5); strokeEdges(frame, view, border);
    frame.ctx.setStroke(color, 2); strokeEdges(frame, view, border);
  }
}
