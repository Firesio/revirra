/** The wires of the grids from mast to mast with the current running along them, and the joined fields of filter towers. */

import { project, type View } from "../camera.js";
import type { MapScene } from "../scene.js";
import type { WireView } from "../types.js";
import type { GroundMap } from "../world-state.js";
import type { Point } from "./actions.js";
import { BUILDING_PLACES, cellScale, MIDDLE } from "./cell-layout.js";
import { type Frame, glow } from "./marks.js";

const PULSE_MS = 2600;
const LIVE = "253, 224, 71";
const DEAD = "148, 163, 184";
const FIELD = "103, 232, 249";

/** The top of the mast: where its picture stands, or the middle of the cell from further away. */
function mastTop(view: View, ground: GroundMap, mast: WireView["from"], isClose: boolean): Point | null {
  const p = project(view, mast);
  if (!p.visible) return null;
  const cell = ground.get(mast.h3Index);
  if (!isClose || !cell) return { x: p.x, y: p.y };
  const { widthPx, buildingPx, roomy } = cellScale(cell, p.pxPerKm);
  const at = cell.structures.filter((s) => s.template !== "landing_pad").findIndex((s) => s.id === mast.structureId);
  const place = (roomy ? BUILDING_PLACES[at] : undefined) ?? MIDDLE;
  return { x: p.x + place.x * widthPx, y: p.y + place.y * widthPx - buildingPx * 0.7 };
}

const isInSight = ({ width, height }: Frame, a: Point, b: Point): boolean =>
  Math.max(a.x, b.x) > 0 && Math.min(a.x, b.x) < width && Math.max(a.y, b.y) > 0 && Math.min(a.y, b.y) < height;

function alongWire(a: Point, b: Point, share: number): Point {
  const sag = Math.hypot(b.x - a.x, b.y - a.y) * 0.07;
  return { x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share + sag * 4 * share * (1 - share) };
}

function strokeWire({ ctx }: Frame, a: Point, b: Point, shift: number): void {
  ctx.beginPath(); ctx.moveTo(a.x + shift, a.y + shift);
  for (let i = 1; i <= 12; i += 1) { const p = alongWire(a, b, i / 12); ctx.lineTo(p.x + shift, p.y + shift); }
  ctx.stroke();
}

function drawWire(frame: Frame, a: Point, b: Point, isLive: boolean, isClose: boolean): void {
  const { ctx } = frame;
  const rgb = isLive ? LIVE : DEAD;
  ctx.setStroke("rgba(6, 8, 11, 0.8)", 3.4); strokeWire(frame, a, b, 0);
  ctx.setStroke(`rgba(${rgb}, 0.85)`, 1.4); strokeWire(frame, a, b, 0);
  if (isClose) { ctx.setStroke("rgba(203, 213, 225, 0.55)", 1.1); strokeWire(frame, a, b, 5); }
  if (!isLive) return;
  const spark = alongWire(a, b, frame.still ? 0.5 : (frame.timeMs / PULSE_MS) % 1);
  glow(ctx, spark.x, spark.y, isClose ? 11 : 6, rgb, 0.9);
}

/** Two fields that join: a soft curtain of light from tower to tower, breathing slowly. */
function drawField({ ctx, timeMs, still }: Frame, a: Point, b: Point, isClose: boolean): void {
  const breath = still ? 0.75 : 0.65 + 0.25 * Math.sin(timeMs / 1100);
  for (const [width, alpha] of [[isClose ? 16 : 8, 0.1], [isClose ? 7 : 4, 0.18], [1.3, 0.75]] as const) {
    ctx.setStroke(`rgba(${FIELD}, ${(alpha * breath).toFixed(3)})`, width);
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
}

export function drawWires(frame: Frame, view: View, { world, ground }: MapScene, isClose: boolean): void {
  for (const { kind, from, to, isLive } of world.wires) {
    const a = mastTop(view, ground, from, isClose); const b = mastTop(view, ground, to, isClose);
    if (!a || !b || !isInSight(frame, a, b)) continue;
    if (kind === "field") drawField(frame, a, b, isClose); else drawWire(frame, a, b, isLive, isClose);
  }
}
