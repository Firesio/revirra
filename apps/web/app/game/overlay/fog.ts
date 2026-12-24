/** Banks of acid fog: the painted vapour round what stands in it, its name, and the ground it will cross next. */

import { project, type View } from "../camera.js";
import { driftedFront } from "../fronts.js";
import { clamp, distanceKm } from "../geo.js";
import type { FrontView, GroundView } from "../types.js";
import type { Frame, Tag } from "./marks.js";

export type FogBank = FrontView;

const FOG = "176, 200, 62";
/** Smaller than this on the screen, the colour on the ground says it all. */
const STAIN_PX = 5;
/** The path is drawn this many surface hours ahead: about half an hour for the viewer. */
const AHEAD_HOURS = 6;
const CHEVRONS = 6;
/** Smaller than this on the screen a bank is only its colour on the ground. */
const MIN_PX = 26;

/** How high the vapour stands. Everything on the map is drawn larger than life, and so is this. */
export function fogHeightKm(radiusKm: number): number {
  return clamp(radiusKm * 0.26, 0.35, 1.6);
}

/** No two banks have the same shape. */
export function fogSeed(id: string): number {
  return [...id].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 997, 7) / 10;
}

export function fogBanks(fronts: readonly FrontView[]): FogBank[] {
  return fronts.filter((f) => f.kind === "acid_fog");
}

/** One cell of full cover takes out this much, and each further kind of plant adds to it (`ground.json`). */
const CAUGHT_PER_CELL = 0.56;
const MIXED_BONUS = 0.25;

/** Living ground a bank is crossing or has just crossed, the densest first. */
export function coverNear(bank: FogBank, living: readonly GroundView[], most: number): { readonly cell: GroundView; readonly caught: number }[] {
  return living.filter((cell) => distanceKm(bank, cell) < bank.radiusKm * 2)
    .map((cell) => ({ cell, caught: CAUGHT_PER_CELL * cell.biomass * (1 + MIXED_BONUS * Math.max(0, (cell.flora?.length ?? 1) - 1)) }))
    .sort((a, b) => b.caught - a.caught).slice(0, most);
}

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

/** The part of the page a bank can cover, or null when it is out of sight. */
export function bankBox(view: View, bank: FogBank): Box | null {
  const p = project(view, bank); const r = bank.radiusKm * p.pxPerKm * 1.45;
  if (!p.visible || r < STAIN_PX) return null;
  const rise = fogHeightKm(bank.radiusKm) * p.pxPerKm * 1.6;
  const x0 = clamp(p.x - r, 0, view.width); const x1 = clamp(p.x + r, 0, view.width);
  const y0 = clamp(p.y - r - rise, 0, view.height); const y1 = clamp(p.y + r, 0, view.height);
  return x1 - x0 < 1 || y1 - y0 < 1 ? null : { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** The vapour under what stands in it, and once more, thinner, over it: so things sink into the bank. */
export function drawVapour({ ctx, width, height }: Frame, picture: unknown, share: number): void {
  if (picture === null) return;
  ctx.save();
  ctx.setAlpha(share);
  ctx.drawCanvasImage(picture, 0, 0, width, height);
  ctx.restore();
}

/** Soft arrowheads on the ground it has yet to cross, running ahead of it and fading out. */
function drawCourse(frame: Frame, view: View, bank: FogBank): void {
  const { ctx } = frame;
  const from = driftedFront(bank, ((bank.radiusKm * 1.15) / Math.max(0.1, bank.kmPerHour ?? 0)) * 60);
  const run = frame.still ? 0 : (frame.timeMs / 3200) % 1;
  for (let i = 0; i < CHEVRONS; i += 1) {
    const share = (i + run) / CHEVRONS;
    const at = project(view, driftedFront(from, share * AHEAD_HOURS * 60)); const next = project(view, driftedFront(from, share * AHEAD_HOURS * 60 + 20));
    const length = Math.hypot(next.x - at.x, next.y - at.y);
    if (!at.visible || !next.visible || length < 0.5) continue;
    const ux = (next.x - at.x) / length; const uy = (next.y - at.y) / length;
    const size = clamp(at.pxPerKm * 0.24, 5, 13); const seen = Math.min(1, share * 5) * (1 - share) * 0.8;
const bx = at.x - ux * size; const by = at.y - uy * size; const wide = size * 0.62;
    ctx.beginPath(); ctx.moveTo(bx - uy * wide, by + ux * wide); ctx.lineTo(at.x, at.y); ctx.lineTo(bx + uy * wide, by - ux * wide);
    ctx.setStroke(`rgba(6, 8, 11, ${(0.5 * seen).toFixed(2)})`, 4.5); ctx.stroke();
    ctx.setStroke(`rgba(${FOG}, ${seen.toFixed(2)})`, 2); ctx.stroke();
  }
}

/** What the picture of the vapour does not say: where the bank goes, and how fast. */
export function drawFogs(frame: Frame, view: View, fronts: readonly FrontView[], tags: Tag[]): void {
  for (const bank of fogBanks(fronts)) {
    const p = project(view, bank); const rx = bank.radiusKm * p.pxPerKm;
    if (!p.visible || rx < MIN_PX || p.x < -2 * rx || p.x > frame.width + 2 * rx || p.y < -2 * rx || p.y > frame.height + 2 * rx) continue;
    const ry = rx * Math.max(0.35, view.cosPitch);
    if ((bank.kmPerHour ?? 0) > 0) drawCourse(frame, view, bank);
    tags.push({ x: p.x, y: p.y + ry + 24, altY: p.y - ry - 40, text: `Acid fog, ${(bank.kmPerHour ?? 0).toFixed(1)} km/h`, accent: `rgba(${FOG}, 0.9)`, priority: 70 });
  }
}
