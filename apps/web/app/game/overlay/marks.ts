/** Boxes and text shared by everything drawn on top of the ground. */

import type { Canvas2DSink } from "../canvas-port.js";
import { type IconName, drawIcon } from "../icons.js";

export const MAP_FONT_PX = 13.5;

export function mapFont(px: number, weight: "600" | "bold" | "italic 500" = "bold"): string {
  return `${weight} ${px.toFixed(1)}px ui-sans-serif, system-ui, sans-serif`;
}

export interface ScreenBox {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

export function boxesOverlap(a: ScreenBox, b: ScreenBox): boolean {
  return a.x < b.x + b.w + 4 && a.x + a.w + 4 > b.x && a.y < b.y + b.h + 3 && a.y + a.h + 3 > b.y;
}

/** Everything one frame of the overlay needs to know about the screen. */
export interface Frame {
  readonly ctx: Canvas2DSink;
  readonly width: number;
  readonly height: number;
  readonly timeMs: number;
  /** Things keep still for viewers who asked for less motion. */
  readonly still: boolean;
  readonly textScale: number;
  /** Space already used by robots, bubbles and labels. */
  readonly taken: ScreenBox[];
}

/** Where the heading and the buttons lie over the map: no name belongs under them. */
export function spaceUnderHud(width: number): ScreenBox[] {
  return width < 900 ? [{ x: 0, y: 0, w: 256, h: 74 }, { x: width - 112, y: 0, w: 112, h: 52 }] : [{ x: 0, y: 0, w: 470, h: 70 }, { x: width - 300, y: 0, w: 300, h: 56 }];
}

export function glow(ctx: Canvas2DSink, x: number, y: number, radius: number, rgb: string, alpha: number): void {
  ctx.setRadialGradientFill(x, y, 0, x, y, radius, [{ offset: 0, color: `rgba(${rgb}, ${alpha.toFixed(3)})` }, { offset: 1, color: `rgba(${rgb}, 0)` }]);
  ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.fill();
}

export interface Tag {
  readonly x: number;
  /** Where the upper edge goes, just below what is named. */
  readonly y: number;
  /** Second choice: where the lower edge goes, just above what is named. */
  readonly altY?: number;
  readonly text: string;
  readonly accent: string;
  readonly priority: number;
  readonly icon?: IconName;
  /** Colour of the icon and the progress, when it is not that of the edge. */
  readonly tint?: string;
  /** A second fact after the name: how many of something. */
  readonly count?: { readonly icon: IconName; readonly text: string };
  readonly progress?: number;
}

/** From here on a tag is drawn even over another one. */
const MUST_SHOW = 85;

export function drawTags(frame: Frame, tags: readonly Tag[]): void {
  const { ctx, width, height, taken } = frame;
  const fs = MAP_FONT_PX * frame.textScale;
  ctx.setFont(mapFont(fs));
  let optional = width < 700 ? 4 : 10;
  for (const tag of [...tags].sort((a, b) => b.priority - a.priority)) {
    const must = tag.priority >= MUST_SHOW;
    if (tag.x < 0 || tag.x > width || tag.y < 0 || tag.y > height || (!must && optional <= 0)) continue;
    const w = ctx.measureTextWidth(tag.text) + (tag.icon ? fs + 19 : 14) + (tag.count ? ctx.measureTextWidth(tag.count.text) + fs + (tag.text ? 12 : 3) : 0);
    const h = fs + (tag.progress !== undefined ? 13 : 9);
    const x = Math.max(8, Math.min(width - w - 8, tag.x - w / 2));
    // Only what must be shown may stand a line away from what it names.
    const rows = [tag.y, ...(tag.altY === undefined ? [] : [tag.altY - h]), ...(must ? [tag.y + h + 4] : [])].map((y) => ({ x, y, w, h }));
    const spot = rows.find((box) => !taken.some((t) => boxesOverlap(box, t))) ?? (must ? rows[0] : undefined);
    if (!spot) continue;
    taken.push(spot);
    if (!must) optional -= 1;
    drawTag(ctx, tag, spot, fs);
  }
}

function drawTag(ctx: Canvas2DSink, tag: Tag, box: ScreenBox, fs: number): void {
  ctx.setFill("rgba(6, 8, 11, 0.86)");
  ctx.beginPath(); ctx.roundRect(box.x, box.y, box.w, box.h, 5); ctx.fill();
  ctx.setStroke(tag.accent, 1); ctx.stroke();
  const tint = tag.tint ?? tag.accent;
  if (tag.progress !== undefined) {
    ctx.setFill(tint);
    ctx.fillRect(box.x + 3, box.y + box.h - 4, (box.w - 6) * Math.max(0.03, Math.min(1, tag.progress)), 2.5);
  }
  const midY = box.y + (box.h - (tag.progress !== undefined ? 4 : 0)) / 2;
  if (tag.icon) drawIcon(ctx, tag.icon, box.x + 6 + fs / 2, midY, fs * 1.1, tint);
  ctx.setFill("#f8fafc");
  ctx.fillText(tag.text, box.x + (tag.icon ? fs + 12 : 7), midY + fs * 0.35);
  if (!tag.count) return;
  const from = box.x + box.w - 7 - ctx.measureTextWidth(tag.count.text);
  drawIcon(ctx, tag.count.icon, from - 3 - fs / 2, midY, fs, "#cbd5e1");
  ctx.setFill("#cbd5e1");
  ctx.fillText(tag.count.text, from, midY + fs * 0.35);
}
