/**
 * Speech bubbles over robots. The map only carries what was just said aloud; a thought shows for the
 * selected robot alone. Everything older is read in the robot's panel.
 */

import type { Canvas2DSink } from "../canvas-port.js";
import { drawIcon } from "../icons.js";
import { leadOf, spokenWords } from "../speech.js";
import type { UnitView } from "../types.js";
import { boxesOverlap, type Frame, mapFont, MAP_FONT_PX, type ScreenBox } from "./marks.js";

export interface UnitBubble {
  readonly unitId: string;
  readonly kind: "radio" | "thought";
  readonly text: string;
}

/** World minutes a line stays on the map: two real minutes. */
const FRESH_MIN = 24;
const MAX_LINES = 2;

export function isSpeaking(unit: UnitView, epochMin: number): boolean {
  return unit.latestRadio !== undefined && unit.latestRadioAtMin !== undefined && epochMin - unit.latestRadioAtMin <= FRESH_MIN;
}

/** Said to a chassis of another node. */
function speaksAcross(unit: UnitView, units: readonly UnitView[]): boolean {
  return (unit.latestRadioTo ?? []).some((id) => units.some((u) => u.unitId === id && u.nodeId !== unit.nodeId));
}

/** The selected robot first, then talk between nodes, then the newest speech, one bubble per cell so they never pile up. */
export function pickUnitBubbles(units: readonly UnitView[], focusUnitId: string | null, epochMin: number, limit: number): UnitBubble[] {
  const out: UnitBubble[] = [];
  const cells = new Set<string>();
  const focus = units.find((u) => u.unitId === focusUnitId);
  if (focus) {
    if (focus.latestRadio !== undefined && isSpeaking(focus, epochMin)) out.push({ unitId: focus.unitId, kind: "radio", text: focus.latestRadio });
    else if (focus.latestThought) out.push({ unitId: focus.unitId, kind: "thought", text: focus.latestThought });
    cells.add(focus.h3Index);
  }
  const speaking = units.filter((u) => isSpeaking(u, epochMin))
    .sort((a, b) => Number(speaksAcross(b, units)) - Number(speaksAcross(a, units)) || (b.latestRadioAtMin ?? 0) - (a.latestRadioAtMin ?? 0));
  for (const unit of speaking) {
    if (out.length >= limit) break;
    if (cells.has(unit.h3Index) || unit.latestRadio === undefined) continue;
    cells.add(unit.h3Index);
    out.push({ unitId: unit.unitId, kind: "radio", text: unit.latestRadio });
  }
  return out;
}

const READABLE = new Map<string, string>();

/** The first sentence: the rest is read in the Chronicle. */
function readable(raw: string): string {
  const cached = READABLE.get(raw);
  if (cached !== undefined) return cached;
  if (READABLE.size > 200) READABLE.clear();
  const text = leadOf(spokenWords(raw));
  READABLE.set(raw, text);
  return text;
}

/** `OSTREL-X → TAMSIN-H`, or the speaker alone when it speaks to everybody. */
export function bubbleHeading(unit: UnitView, units: readonly UnitView[]): string {
  const heard = (unit.latestRadioTo ?? []).flatMap((id) => units.find((u) => u.unitId === id)?.callsign ?? []);
  const [first, ...others] = heard;
  if (first === undefined) return unit.callsign;
  return `${unit.callsign} → ${first}${others.length > 0 ? ` +${String(others.length)}` : ""}`;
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

export interface BubbleAnchor {
  readonly x: number;
  readonly topY: number;
}

/** Room at the top of the screen that belongs to the heading. */
const HEAD_PX = 76;

/** Space between a bubble and what is under it. */
const GAP_PX = 14;
const MAX_LIFT_PX = 190;

/** Just over the robot, or higher where the bubble would hide buildings and ruins. */
export function liftClear(box: ScreenBox, obstacles: readonly ScreenBox[]): ScreenBox {
  let lifted = box;
  for (let step = 0; step < 6; step += 1) {
    const under = obstacles.find((o) => boxesOverlap(lifted, o));
    if (!under) return lifted;
    lifted = { ...lifted, y: under.y - lifted.h - GAP_PX / 2 };
    if (lifted.y < HEAD_PX || box.y - lifted.y > MAX_LIFT_PX) return box;
  }
  return box;
}

interface Words {
  readonly heading: string;
  readonly color: string;
  readonly lines: readonly string[];
}

/** Draws the bubbles that fit and marks the space they take, so labels keep clear of them. */
export function drawUnitBubbles(frame: Frame, bubbles: readonly UnitBubble[], units: readonly UnitView[], anchors: ReadonlyMap<string, BubbleAnchor>, pictures: readonly ScreenBox[]): void {
  const { ctx, width, textScale, taken } = frame;
  const fs = MAP_FONT_PX * textScale;
  const drawn: ScreenBox[] = [];
  const obstacles = [...pictures, ...taken];
  for (const bubble of bubbles) {
    const anchor = anchors.get(bubble.unitId); const unit = units.find((u) => u.unitId === bubble.unitId);
    if (!unit || !anchor || anchor.x < 0 || anchor.x > width) continue;
    ctx.setFont(mapFont(fs, "600"));
    const lines = wrapToWidth(readable(bubble.text), (width < 700 ? 170 : 230) * textScale, MAX_LINES, (t) => ctx.measureTextWidth(t));
    if (lines.length === 0) continue;
    const heading = bubble.kind === "radio" ? bubbleHeading(unit, units) : unit.callsign;
    ctx.setFont(mapFont(fs));
    const headingWidth = ctx.measureTextWidth(heading) + fs + 6;
    ctx.setFont(mapFont(fs, "600"));
    const w = Math.max(headingWidth, ...lines.map((l) => ctx.measureTextWidth(l))) + 20;
    const h = (lines.length + 1) * (fs + 4) + 13;
    const box = liftClear({ x: Math.max(8, Math.min(width - w - 8, anchor.x - w / 2)), y: anchor.topY - h - GAP_PX, w, h }, obstacles);
    if (box.y < HEAD_PX || drawn.some((t) => boxesOverlap(box, t))) continue;
    drawn.push(box);
    drawBubble(ctx, bubble, box, { heading, color: unit.color, lines }, anchor, fs);
  }
  taken.push(...drawn);
}

function drawTail(ctx: Canvas2DSink, bubble: UnitBubble, x: number, bottom: number, tipY: number, fill: string, stroke: string): void {
  if (tipY - bottom > GAP_PX + 2) {
    ctx.setStroke(stroke, 1.6);
    ctx.beginPath(); ctx.moveTo(x, bottom); ctx.lineTo(x, tipY); ctx.stroke();
  }
  ctx.setFill(fill);
  if (bubble.kind === "radio") {
    ctx.beginPath(); ctx.moveTo(x - 7, bottom - 1); ctx.lineTo(x, Math.min(tipY, bottom + 11)); ctx.lineTo(x + 7, bottom - 1); ctx.closePath(); ctx.fill();
    return;
  }
  ctx.setStroke(stroke, 1.2);
  for (const [dy, r] of [[5, 3.6], [12, 2.2]] as const) { ctx.beginPath(); ctx.arc(x, bottom + dy, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke(); }
}

/** Dark, with the edge and the heading in the colour of the speaker's node: every such colour reads well on it. */
function drawBubble(ctx: Canvas2DSink, bubble: UnitBubble, box: ScreenBox, { heading, color, lines }: Words, anchor: BubbleAnchor, fs: number): void {
  const isRadio = bubble.kind === "radio";
  const fill = isRadio ? "rgba(12, 18, 27, 0.96)" : "rgba(48, 30, 76, 0.94)";
  const stroke = isRadio ? color : "#a78bfa";
  ctx.setFill(fill);
  ctx.beginPath(); ctx.roundRect(box.x, box.y, box.w, box.h, isRadio ? 8 : 15); ctx.fill();
  ctx.setStroke(stroke, 2); ctx.stroke();
  drawTail(ctx, bubble, Math.max(box.x + 14, Math.min(box.x + box.w - 14, anchor.x)), box.y + box.h, anchor.topY, fill, stroke);
  const row = (i: number): number => box.y + 6 + fs + i * (fs + 4);
  drawIcon(ctx, bubble.kind, box.x + 10 + fs / 2, row(0) - fs * 0.35, fs * 1.1, stroke);
  ctx.setFont(mapFont(fs)); ctx.setFill(isRadio ? color : "#c4b5fd");
  ctx.fillText(heading, box.x + fs + 16, row(0));
  ctx.setFont(mapFont(fs, "600")); ctx.setFill(isRadio ? "#f8fafc" : "#ede9fe");
  lines.forEach((line, i) => ctx.fillText(line, box.x + 10, row(i + 1)));
}
