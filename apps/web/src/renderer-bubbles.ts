/**
 * Speech bubbles over robots. The map only carries what was just said aloud; a thought shows for the
 * selected robot alone. Everything older is read in the robot's panel.
 */

import type { Canvas2DSink } from "./canvas-port.js";
import { humanizeAgentText } from "./display-format.js";
import { drawIcon } from "./icons.js";
import { boxesOverlap, mapFont, MAP_FONT_PX, type ScreenBox } from "./renderer-labels.js";
import type { UnitView } from "./types.js";

export interface UnitBubble {
  readonly unitId: string;
  readonly kind: "radio" | "thought";
  readonly text: string;
}

/** Subticks a line stays on the map: about two minutes at the live pace. */
const FRESH_SUBTICKS = 8;
const MAX_LINES = 2;

/** The selected robot first, then the newest speech, one bubble per hex so they never pile up. */
export function pickUnitBubbles(units: readonly UnitView[], focusUnitId: string | null, subtick: number, limit: number): UnitBubble[] {
  const spoken = units.flatMap((unit) => {
    const last = unit.timeline.find((e) => e.radio !== undefined);
    return last?.radio !== undefined && subtick - last.subtick <= FRESH_SUBTICKS ? [{ unit, said: last.subtick, text: last.radio }] : [];
  });
  const focus = units.find((u) => u.unitId === focusUnitId);
  const out: UnitBubble[] = [];
  const takenHexes = new Set<string>();
  if (focus) {
    const speech = spoken.find((s) => s.unit === focus);
    if (speech) out.push({ unitId: focus.unitId, kind: "radio", text: speech.text });
    else if (focus.latestThought) out.push({ unitId: focus.unitId, kind: "thought", text: focus.latestThought });
    takenHexes.add(focus.h3Index);
  }
  for (const { unit, text } of spoken.sort((a, b) => b.said - a.said)) {
    if (out.length >= limit) break;
    if (takenHexes.has(unit.h3Index)) continue;
    takenHexes.add(unit.h3Index);
    out.push({ unitId: unit.unitId, kind: "radio", text });
  }
  return out;
}

const READABLE = new Map<string, string>();

function readable(raw: string): string {
  const cached = READABLE.get(raw);
  if (cached !== undefined) return cached;
  if (READABLE.size > 200) READABLE.clear();
  const text = humanizeAgentText(raw);
  READABLE.set(raw, text);
  return text;
}

export function wrapToWidth(text: string, maxWidth: number, maxLines: number, measure: (t: string) => number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (measure(next) <= maxWidth || !line) { line = next; continue; }
    lines.push(line); line = word;
    if (lines.length === maxLines) break;
  }
  if (lines.length < maxLines) return line ? [...lines, line] : lines;
  let last = `${lines[maxLines - 1] ?? ""}…`;
  while (last.length > 2 && measure(last) > maxWidth) last = `${last.slice(0, -2)}…`;
  return [...lines.slice(0, maxLines - 1), last];
}

function drawTail(ctx: Canvas2DSink, bubble: UnitBubble, x: number, bottom: number, tipY: number, fill: string, stroke: string): void {
  ctx.setFill(fill);
  if (bubble.kind === "radio") {
    ctx.beginPath(); ctx.moveTo(x - 7, bottom - 1); ctx.lineTo(x, Math.min(tipY, bottom + 10)); ctx.lineTo(x + 7, bottom - 1); ctx.closePath(); ctx.fill();
    return;
  }
  ctx.setStroke(stroke, 1.2);
  for (const [dy, r] of [[5, 3.6], [12, 2.2]] as const) { ctx.beginPath(); ctx.arc(x, bottom + dy, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
}

export interface BubbleAnchor {
  readonly x: number;
  readonly topY: number;
}

/** Draws the bubbles that fit and returns the space they took, so labels keep clear of them. */
export function drawUnitBubbles(
  ctx: Canvas2DSink, bubbles: readonly UnitBubble[], anchors: ReadonlyMap<string, BubbleAnchor>, width: number, textScale: number,
): ScreenBox[] {
  const fs = MAP_FONT_PX * textScale;
  const taken: ScreenBox[] = [];
  for (const bubble of bubbles) {
    const anchor = anchors.get(bubble.unitId);
    if (!anchor || anchor.x < 0 || anchor.x > width) continue;
    ctx.setFont(mapFont(fs, "600"));
    const lines = wrapToWidth(readable(bubble.text), (width < 700 ? 150 : 200) * textScale, MAX_LINES, (t) => ctx.measureTextWidth(t));
    if (lines.length === 0) continue;
    const w = Math.max(...lines.map((l) => ctx.measureTextWidth(l))) + fs + 24;
    const h = lines.length * (fs + 4) + 13;
    const box = { x: Math.max(8, Math.min(width - w - 8, anchor.x - w / 2)), y: anchor.topY - h - 14, w, h };
    if (box.y < (width <= 900 ? 128 : 110) || taken.some((t) => boxesOverlap(box, t))) continue;
    taken.push(box);
    drawBubble(ctx, bubble, box, lines, anchor, fs);
  }
  return taken;
}

function drawBubble(ctx: Canvas2DSink, bubble: UnitBubble, box: ScreenBox, lines: readonly string[], anchor: BubbleAnchor, fs: number): void {
  const radio = bubble.kind === "radio";
  const fill = radio ? "rgba(241, 245, 249, 0.96)" : "rgba(48, 30, 76, 0.94)";
  const stroke = radio ? "#2dd4bf" : "#a78bfa";
  const ink = radio ? "#0f172a" : "#ede9fe";
  ctx.save?.();
  ctx.setFill(fill);
  ctx.beginPath(); ctx.roundRect(box.x, box.y, box.w, box.h, radio ? 8 : 15); ctx.fill();
  ctx.setStroke(stroke, 1.5); ctx.stroke();
  drawTail(ctx, bubble, Math.max(box.x + 14, Math.min(box.x + box.w - 14, anchor.x)), box.y + box.h, anchor.topY, fill, stroke);
  drawIcon(ctx, bubble.kind, box.x + 9 + fs / 2, box.y + 9 + fs / 2, fs * 1.15, radio ? "#0f766e" : "#c4b5fd");
  ctx.setFill(ink);
  lines.forEach((line, i) => ctx.fillText(line, box.x + fs + 15, box.y + 6 + fs + i * (fs + 4)));
  ctx.restore?.();
}
