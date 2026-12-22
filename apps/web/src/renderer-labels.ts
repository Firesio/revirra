/** Map text: placed by priority, kept next to what it names, dropped when there is no room. */

import type { Canvas2DSink } from "./canvas-port.js";
import { type IconName, drawIcon } from "./icons.js";

export const MAP_FONT_PX = 13.5;

export function mapFont(px: number, weight: "600" | "bold" = "bold"): string {
  return `${weight} ${px.toFixed(1)}px ui-sans-serif, system-ui, sans-serif`;
}

export interface FloatingLabelItem {
  readonly x: number;
  readonly y: number;
  /** Second choice, for something that can be named above or below. */
  readonly altY?: number;
  readonly text: string;
  readonly accent: string;
  readonly bg: string;
  readonly textColor: string;
  readonly priority: number;
  readonly icon?: IconName;
  readonly progressPct?: number;
}

export interface ScreenBox {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}

interface PlacedLabel extends ScreenBox {
  readonly item: FloatingLabelItem;
}

export function boxesOverlap(a: ScreenBox, b: ScreenBox): boolean {
  return a.x < b.x + b.w + 4 && a.x + a.w + 4 > b.x && a.y < b.y + b.h + 3 && a.y + a.h + 3 > b.y;
}

/** At or above this a label is always drawn, even over another one. */
const MUST_SHOW = 85;

/** Everything below that shares a small allowance, so text never covers the map. */
function optionalLimit(width: number): number {
  return width < 700 ? 4 : 8;
}

/** Tries the wanted spot, then the other side, then one row up and one row down. Further away it would name the wrong thing. */
function findSpot(item: FloatingLabelItem, box: ScreenBox, taken: readonly ScreenBox[], maxHeight: number): ScreenBox | null {
  const flip = item.altY === undefined ? [] : [item.altY - item.y];
  for (const dy of [0, ...flip, -(box.h + 4), box.h + 4]) {
    const spot = { ...box, y: Math.max(66, Math.min(maxHeight - box.h - 76, box.y + dy)) };
    if (!taken.some((t) => boxesOverlap(spot, t))) return spot;
  }
  return item.priority >= MUST_SHOW ? { ...box, y: Math.max(66, Math.min(maxHeight - box.h - 76, box.y)) } : null;
}

function drawLabel(ctx: Canvas2DSink, label: PlacedLabel, fs: number): void {
  const { item, x, y, w, h } = label;
  ctx.setFill(item.bg);
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 5); ctx.fill();
  ctx.setStroke(item.accent, 1); ctx.stroke();
  if (item.progressPct !== undefined) {
    ctx.setFill(item.accent);
    ctx.fillRect(x + 3, y + h - 4, (w - 6) * Math.max(0.03, Math.min(1, item.progressPct)), 2.5);
  }
  const textX = item.icon ? x + fs + 12 : x + 7;
  const midY = y + (h - (item.progressPct !== undefined ? 4 : 0)) / 2;
  if (item.icon) drawIcon(ctx, item.icon, x + 6 + fs / 2, midY, fs * 1.1, item.accent);
  ctx.setFont(mapFont(fs));
  ctx.setFill(item.textColor);
  ctx.fillText(item.text, textX, midY + fs * 0.35);
}

export function drawResolvedLabels(
  ctx: Canvas2DSink, items: readonly FloatingLabelItem[], width: number, height: number,
  textScale: number, reserved: readonly ScreenBox[] = [],
): void {
  const fs = MAP_FONT_PX * textScale;
  ctx.setFont(mapFont(fs));
  const placed: PlacedLabel[] = [];
  let optional = optionalLimit(width);
  for (const item of [...items].sort((a, b) => b.priority - a.priority)) {
    // Clamping a name to the edge would pin it to nothing: what it names is out of view.
    if (item.x < 0 || item.x > width || item.y < 0 || item.y > height || (item.priority < MUST_SHOW && optional <= 0)) continue;
    const w = ctx.measureTextWidth(item.text) + (item.icon ? fs + 19 : 14);
    const h = fs + (item.progressPct !== undefined ? 13 : 9);
    const x = Math.max(8, Math.min(width - w - 8, item.x - w / 2));
    const spot = findSpot(item, { x, y: item.y - h / 2, w, h }, [...reserved, ...placed], height);
    if (!spot) continue;
    placed.push({ ...spot, item });
    if (item.priority < MUST_SHOW) optional -= 1;
  }
  for (const label of placed.reverse()) drawLabel(ctx, label, fs);
}
