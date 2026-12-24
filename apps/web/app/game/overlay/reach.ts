/**
 * The ground the opened building works on, spreading the way its work does: current runs out along the cells,
 * acid is drawn in, a call goes out in rings, a mast sweeps the sky around it, lime and roots creep, smoke drifts.
 */

import { project, type View } from "../camera.js";
import { distanceKm, type LatLon, RAD } from "../geo.js";
import type { MapScene } from "../scene.js";
import { REACH_RGB } from "../structure-facts.js";
import type { ReachView } from "../types.js";
import { type Frame, glow } from "./marks.js";
import { type CellShape, fillShapes, shapesOf, sidesOf, strokeSides } from "./outlines.js";

const KM_PER_DEG = 111.2;
const TURN = Math.PI * 2;
/** Corners of a circle on the ground. */
const STEPS = 72;

function around({ lat, lon }: LatLon, km: number, angle: number): LatLon {
  return { lat: lat + (Math.cos(angle) * km) / KM_PER_DEG, lon: lon + (Math.sin(angle) * km) / KM_PER_DEG / Math.max(0.05, Math.cos(lat * RAD)) };
}

/** Left open where it goes behind the horizon. */
function strokeCircle({ ctx }: Frame, view: View, at: LatLon, km: number): void {
  let isOpen = false;
  ctx.beginPath();
  for (let i = 0; i <= STEPS; i += 1) {
    const p = project(view, around(at, km, (i / STEPS) * TURN));
    if (p.visible) { if (isOpen) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y); }
    isOpen = p.visible;
  }
  ctx.stroke();
}

function drawEdge(frame: Frame, view: View, at: LatLon, km: number, rgb: string): void {
  frame.ctx.setStroke("rgba(4, 6, 9, 0.5)", 4); strokeCircle(frame, view, at, km);
  frame.ctx.setLineDash([9, 7]);
  frame.ctx.setStroke(`rgba(${rgb}, 0.9)`, 1.8); strokeCircle(frame, view, at, km);
  frame.ctx.setLineDash([]);
}

/** A call: rings that leave the antenna and grow faint on the way to the edge. */
function drawCall(frame: Frame, view: View, at: LatLon, km: number, rgb: string): void {
  drawEdge(frame, view, at, km, rgb);
  for (let i = 0; i < 4; i += 1) {
    const share = ((frame.still ? 0.2 : frame.timeMs / 5200) + i / 4) % 1;
    frame.ctx.setStroke(`rgba(${rgb}, ${(0.75 * (1 - share)).toFixed(3)})`, 3 - 2 * share);
    strokeCircle(frame, view, at, Math.max(0.05, km * share));
  }
}

/** A watch: one beam that turns, with its light trailing behind. */
function drawWatch(frame: Frame, view: View, at: LatLon, km: number, rgb: string): void {
  const { ctx } = frame; const middle = project(view, at);
  drawEdge(frame, view, at, km, rgb);
  if (!middle.visible) return;
  const head = (frame.still ? 0.1 : (frame.timeMs / 6000) % 1) * TURN;
  for (let i = 0; i < 14; i += 1) {
    const a = project(view, around(at, km, head - i * 0.06)); const b = project(view, around(at, km, head - (i + 1) * 0.06));
    if (!a.visible || !b.visible) continue;
    ctx.setFill(`rgba(${rgb}, ${(0.3 * (1 - i / 14)).toFixed(3)})`);
    ctx.beginPath(); ctx.moveTo(middle.x, middle.y); ctx.lineTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.closePath(); ctx.fill();
  }
}

function centreOf({ corners }: CellShape): LatLon {
  const n = Math.max(1, corners.length); const [first] = corners;
  // Measured from the first corner, so that a cell on the date line does not end up on the other side of the Earth.
  const lon = first?.lon ?? 0;
  return { lat: corners.reduce((sum, c) => sum + c.lat, 0) / n, lon: lon + corners.reduce((sum, c) => sum + ((c.lon - lon + 540) % 360) - 180, 0) / n };
}

/** How the work crosses the land: how long one wave takes, which way it goes and what travels with it. */
interface Spread {
  readonly periodMs: number;
  readonly isInward?: boolean;
  readonly beads: number;
  /** Radius of a bead in shares of a cell, at the start and at the end of its way. */
  readonly from: number;
  readonly to: number;
  readonly fill: number;
}

const SPREAD: Readonly<Record<"power" | "field" | "soil" | "plants" | "smoke", Spread>> = {
  power: { periodMs: 1700, beads: 2, from: 0.05, to: 0.05, fill: 0.12 },
  field: { periodMs: 4200, isInward: true, beads: 4, from: 0.06, to: 0.025, fill: 0.16 },
  soil: { periodMs: 5200, beads: 3, from: 0.03, to: 0.12, fill: 0.2 },
  plants: { periodMs: 6400, beads: 5, from: 0.02, to: 0.06, fill: 0.2 },
  smoke: { periodMs: 7600, beads: 4, from: 0.08, to: 0.4, fill: 0.14 },
};

interface Land {
  readonly shape: CellShape;
  readonly centre: LatLon;
  readonly km: number;
}

/** What travels between the building and one cell. */
function drawBeads(frame: Frame, view: View, at: LatLon, { centre }: Land, spread: Spread, rgb: string, order: number): void {
  const a = project(view, at); const b = project(view, centre);
  if (!a.visible || !b.visible) return;
  const width = 2.2 * b.pxPerKm; const length = Math.hypot(b.x - a.x, b.y - a.y); const isHome = length < width * 0.2;
  for (let i = 0; i < spread.beads; i += 1) {
    const share = ((frame.still ? 0.4 : frame.timeMs / spread.periodMs) + i / spread.beads + order * 0.17) % 1;
    const way = spread.isInward ? 1 - share : share;
    // Within its own cell there is no way to go, so the beads turn around it.
    const angle = (i / spread.beads) * TURN + share * 1.5;
    const sway = Math.sin(share * TURN + i * 2) * width * 0.05;
    const x = isHome ? b.x + Math.cos(angle) * width * 0.4 * way : a.x + (b.x - a.x) * way + (sway * (b.y - a.y)) / Math.max(1, length);
    const y = isHome ? b.y + Math.sin(angle) * width * 0.2 * way : a.y + (b.y - a.y) * way - (sway * (b.x - a.x)) / Math.max(1, length);
    glow(frame.ctx, x, y, Math.max(3, width * (spread.from + (spread.to - spread.from) * share)), rgb, 0.85 * Math.sin(share * Math.PI));
  }
}

function drawCells(frame: Frame, view: View, scene: MapScene, at: LatLon, reach: ReachView, spread: Spread): void {
  const { ctx } = frame; const rgb = REACH_RGB[reach.kind]; const wanted = new Set(reach.cells);
  const land = shapesOf(scene.ground).filter((shape) => wanted.has(shape.h3Index)).map((shape): Land => { const centre = centreOf(shape); return { shape, centre, km: distanceKm(at, centre) }; });
  const farKm = Math.max(1, ...land.map(({ km }) => km));
  const head = frame.still ? 0.5 : (frame.timeMs / spread.periodMs) % 1;
  for (const { shape, km } of land) {
    // One wave of light crosses the cells in the direction the work goes.
    const behind = (head - (spread.isInward ? 1 - km / farKm : km / farKm) * 0.8 + 1) % 1;
    fillShapes(frame, view, [shape], `rgb(${rgb})`, spread.fill * (0.55 + 1.1 * Math.max(0, 1 - behind * 2.2)));
  }
  const border = land.flatMap(({ shape }) => sidesOf(shape, (h3) => h3 === undefined || !wanted.has(h3)));
  ctx.setStroke("rgba(4, 6, 9, 0.5)", 4.5); strokeSides(frame, view, border);
  ctx.setStroke(`rgba(${rgb}, 0.95)`, 2.2); strokeSides(frame, view, border);
  land.forEach((cell, i) => { drawBeads(frame, view, at, cell, spread, rgb, i); });
}

export function drawReaches(frame: Frame, view: View, scene: MapScene): void {
  const { selection, reaches } = scene;
  if (selection.kind !== "structure") return;
  for (const reach of reaches) {
    const { kind, radiusKm = 0 } = reach;
    if (kind === "radio") drawCall(frame, view, selection.at, radiusKm, REACH_RGB.radio);
    else if (kind === "warning") drawWatch(frame, view, selection.at, radiusKm, REACH_RGB.warning);
    else if (kind in SPREAD) drawCells(frame, view, scene, selection.at, reach, SPREAD[kind]);
  }
}
