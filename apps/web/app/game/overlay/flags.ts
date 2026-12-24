/** Places robots told each other about: a flag in the colour of whoever said it. */

import { project, type View } from "../camera.js";
import type { Canvas2DSink } from "../canvas-port.js";
import { drawIcon } from "../icons.js";
import { bareWords } from "../speech.js";
import type { GroundView, PlaceMarkView } from "../types.js";
import type { Frame, Tag } from "./marks.js";
import type { Site } from "./sites.js";
import type { HitArea, MapHit } from "./units.js";

const FLAG_PLACE = { x: 0.2, y: -0.24 } as const;
/** World minutes during which the words show by themselves. */
const FRESH_MIN = 24;
const MAX_WORDS = 64;
/** An older flag stays as a small mark: it was news once. */
const OLD = { size: 0.72, alpha: 0.55 } as const;

function drawFlag(ctx: Canvas2DSink, mark: PlaceMarkView, count: number, x: number, y: number, size: number): void {
  ctx.setFill("rgba(6, 8, 11, 0.78)");
  ctx.beginPath(); ctx.arc(x, y, size * 0.78, 0, Math.PI * 2); ctx.fill();
  ctx.setStroke(mark.color, 1.3); ctx.stroke();
  drawIcon(ctx, "flag", x, y, size, mark.color);
  if (count < 2) return;
  ctx.setFont("bold 12px ui-sans-serif, system-ui, sans-serif"); ctx.setFill("#f8fafc");
  ctx.fillText(String(count), x + size * 0.72, y - size * 0.5);
}

/** `CORVANE-S: clean spring here` */
export function flagWords(mark: PlaceMarkView): string {
  const words = bareWords(mark.text, mark.who);
  return `${mark.who}: ${words.length > MAX_WORDS ? `${words.slice(0, MAX_WORDS - 1).trimEnd()}…` : words}`;
}

export interface FlagLayer {
  readonly hits: HitArea[];
  readonly tags: Tag[];
}

function placeFlag(frame: Frame, layer: FlagLayer, cell: GroundView, spot: { readonly x: number; readonly y: number; readonly size: number }, hovered: MapHit | null, epochMin: number): void {
  const [mark] = cell.marks ?? [];
  if (!mark) return;
  const isHovered = hovered?.kind === "flag" && hovered.h3Index === cell.h3Index;
  const isNews = isHovered || epochMin - mark.epochMin <= FRESH_MIN;
  const { x, y } = spot; const size = spot.size * (isNews ? 1 : OLD.size);
  if (!isNews) frame.ctx.setAlpha(OLD.alpha);
  drawFlag(frame.ctx, mark, cell.marks?.length ?? 0, x, y, size);
  frame.ctx.setAlpha(1);
  // An old flag is background: words may lie over it.
  if (isNews) frame.taken.push({ x: x - size, y: y - size, w: size * 2, h: size * 2 });
  layer.hits.push({ x, y, r: Math.max(16, size), hit: { kind: "flag", h3Index: cell.h3Index } });
  if (isNews) layer.tags.push({ x, y: y + size, altY: y - size, text: flagWords(mark), accent: mark.color, priority: isHovered ? 90 : 35 });
}

export function drawFlags(frame: Frame, layer: FlagLayer, sites: readonly Site[], hovered: MapHit | null, epochMin: number): void {
  for (const { cell, x, y, scale } of sites) {
    placeFlag(frame, layer, cell, { x: x + FLAG_PLACE.x * scale.widthPx, y: y + FLAG_PLACE.y * scale.widthPx, size: Math.max(12, Math.min(22, scale.widthPx * 0.07)) }, hovered, epochMin);
  }
}

/** From afar only what was just said shows: old flags would cover the map. */
export function drawFlagsFar(frame: Frame, view: View, layer: FlagLayer, cells: readonly GroundView[], hovered: MapHit | null, pxPerKm: number, epochMin: number): void {
  if (pxPerKm < 5) return;
  for (const cell of cells) {
    const [mark] = cell.marks ?? [];
    const p = mark && epochMin - mark.epochMin <= FRESH_MIN ? project(view, cell) : null;
    if (p?.visible) placeFlag(frame, layer, cell, { x: p.x, y: p.y, size: 10 }, hovered, epochMin);
  }
}
