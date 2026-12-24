/** What passes between robots: words to whoever they were meant for, goods and power from hand to hand. */

import { project, type View } from "../camera.js";
import { drawIcon } from "../icons.js";
import { type MapScene, unitSpot } from "../scene.js";
import { getMaterialSprite } from "../sprite-atlas.js";
import type { DealView, UnitView } from "../types.js";
import type { Point } from "./actions.js";
import { type BubbleAnchor, isSpeaking } from "./bubbles.js";
import type { DealCard } from "./deal-cards.js";
import { type Frame, glow } from "./marks.js";

const MAX_TALKS = 5;
/** World minutes a handover is shown again and again: two real minutes. */
export const HANDOVER_MIN = 24;
const HOP_MS = 2200;
/** Closer than this two robots are one picture, and nothing can be seen between them. */
const MIN_GAP_PX = 14;
/** To another node, and within the own one. */
const TALK_COLOR = { across: "251, 191, 36", within: "148, 163, 184" } as const;
/** Cards on the map at once. */
const MAX_CARDS = 2;

type Anchors = ReadonlyMap<string, BubbleAnchor>;

/** A point on the arc between two robots, `share` of the way along. */
export function arcPoint(a: Point, b: Point, share: number): Point {
  const lift = Math.min(90, 14 + Math.hypot(b.x - a.x, b.y - a.y) * 0.22);
  return { x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share - lift * 4 * share * (1 - share) };
}

function headOf(unit: UnitView | undefined, view: View, scene: MapScene, anchors: Anchors, timeMs: number): Point | null {
  if (!unit) return null;
  const anchor = anchors.get(unit.unitId);
  if (anchor) return { x: anchor.x, y: anchor.topY + 12 };
  const p = project(view, unitSpot(unit, scene, timeMs));
  return p.visible ? { x: p.x, y: p.y } : null;
}

function strokeArc({ ctx }: Frame, a: Point, b: Point, color: string, width: number): void {
  ctx.setStroke(color, width);
  ctx.beginPath(); ctx.moveTo(a.x, a.y);
  for (let i = 1; i <= 18; i += 1) { const p = arcPoint(a, b, i / 18); ctx.lineTo(p.x, p.y); }
  ctx.stroke();
}

/** Talk inside one Trust is a thin line: it goes on all the time. */
function drawTalk(frame: Frame, a: Point, b: Point, isAcross: boolean): void {
  const rgb = isAcross ? TALK_COLOR.across : TALK_COLOR.within;
  if (Math.hypot(b.x - a.x, b.y - a.y) < MIN_GAP_PX) return;
  frame.ctx.save();
  frame.ctx.setLineDash([3, 6]);
  strokeArc(frame, a, b, `rgba(${rgb}, ${isAcross ? "0.75" : "0.4"})`, isAcross ? 2.2 : 1.1);
  frame.ctx.restore();
  for (const offset of [0, 0.5]) {
    const p = arcPoint(a, b, frame.still ? 0.5 + offset : (frame.timeMs / 1700 + offset) % 1);
    glow(frame.ctx, p.x, p.y, isAcross ? 9 : 5, rgb, isAcross ? 0.9 : 0.6);
  }
}

/** The newest few conversations, those between two nodes first. */
export function drawTalks(frame: Frame, view: View, scene: MapScene, anchors: Anchors): void {
  const { units, epochMin } = scene.world;
  const byId = new Map(units.map((u) => [u.unitId, u]));
  const talks = units.filter((u) => isSpeaking(u, epochMin)).flatMap((from) => (from.latestRadioTo ?? []).flatMap((id) => {
    const to = byId.get(id);
    return to ? [{ from, to, isAcross: to.nodeId !== from.nodeId }] : [];
  }));
  talks.sort((a, b) => Number(b.isAcross) - Number(a.isAcross) || (b.from.latestRadioAtMin ?? 0) - (a.from.latestRadioAtMin ?? 0));
  for (const { from, to, isAcross } of talks.slice(0, MAX_TALKS)) {
    const a = headOf(from, view, scene, anchors, frame.timeMs); const b = headOf(to, view, scene, anchors, frame.timeMs);
    if (a && b) drawTalk(frame, a, b, isAcross);
  }
}

/** The thing itself on its way. Power, which has no picture, is a bolt. */
function drawCarried({ ctx }: Frame, at: Point, material: string | undefined, isInternal: boolean): void {
  const size = isInternal ? 18 : 30;
  if (!isInternal) glow(ctx, at.x, at.y, 26, "253, 224, 71", 0.55);
  const picture = material ? getMaterialSprite(material) : null;
  if (picture) ctx.drawCanvasImage(picture, at.x - size / 2, at.y - size / 2, size, size);
  else drawIcon(ctx, material ? "box" : "bolt", at.x, at.y, size * 0.72, "#fde047");
}

/** What was taken goes to the one who took it. */
function drawHandover(frame: Frame, a: Point, b: Point, deal: DealView): void {
  const { material, returned, returnedMaterial, isInternal } = deal;
  const phase = frame.still ? 0.35 : (frame.timeMs / HOP_MS) % 1;
  if (Math.hypot(b.x - a.x, b.y - a.y) < MIN_GAP_PX) {
    drawCarried(frame, { x: b.x, y: b.y - 26 - 10 * Math.sin(phase * Math.PI) }, material, isInternal);
    return;
  }
  if (!isInternal) strokeArc(frame, a, b, "rgba(253, 224, 71, 0.85)", 3);
  // In a trade the two halves pass each other in turn.
  if (!returned) drawCarried(frame, arcPoint(a, b, phase), material, isInternal);
  else if (phase < 0.5) drawCarried(frame, arcPoint(a, b, phase * 2), material, isInternal);
  else drawCarried(frame, arcPoint(b, a, phase * 2 - 1), returnedMaterial, isInternal);
}

/** Room a panel takes on the right, and the margin a card needs on every side. */
const PANEL_PX = 400;
const CARD_MARGIN = { x: 120, top: 130, bottom: 40 } as const;

/** The spot nearest the middle of the way that is on the screen: two robots may stand far apart. */
function cardSpot(frame: Frame, scene: MapScene, a: Point, b: Point): Point | null {
  const right = frame.width - (scene.hasPanel && frame.width >= 900 ? PANEL_PX : 0);
  const spots = [0.5, 0.4, 0.6, 0.3, 0.7, 0.2, 0.8, 0.1, 0.9].map((share) => arcPoint(a, b, share));
  return spots.find((p) => p.x > CARD_MARGIN.x && p.x < right - CARD_MARGIN.x && p.y > CARD_MARGIN.top && p.y < frame.height - CARD_MARGIN.bottom)
    ?? spots.find((p) => p.x > 0 && p.x < right && p.y > 0 && p.y < frame.height) ?? null;
}

/** Draws what is on its way and tells where its card belongs. From far away two robots are one dot, and there is nothing to see between them. */
export function drawHandovers(frame: Frame, view: View, scene: MapScene, anchors: Anchors): DealCard[] {
  const { units, deals = [], epochMin } = scene.world;
  const cards: DealCard[] = [];
  for (const deal of deals) {
    if (epochMin - deal.epochMin > HANDOVER_MIN) continue;
    const at = (id: string): Point | null => headOf(units.find((u) => u.unitId === id), view, scene, anchors, frame.timeMs);
    const ground = project(view, deal);
    const [giver, taker] = deal.kind === "taken" ? [deal.toUnitId, deal.byUnitId] : [deal.byUnitId, deal.toUnitId];
    const a = deal.isFromGround ? (ground.visible ? ground : null) : at(giver); const b = at(taker);
    const isApart = a && b && Math.hypot(b.x - a.x, b.y - a.y) >= MIN_GAP_PX;
    if (!a || !b || !(isApart || anchors.has(taker))) continue;
    drawHandover(frame, a, b, deal);
    const spot = deal.isInternal || cards.length >= MAX_CARDS ? null : cardSpot(frame, scene, a, b);
    if (spot) cards.push({ deal, at: spot });
  }
  return cards;
}
