/** Robots on the ground: pictures close by, coloured pins from afar. */

import { project, type View } from "../camera.js";
import type { Canvas2DSink } from "../canvas-port.js";
import type { MapScene } from "../scene.js";
import { unitSpot } from "../scene.js";
import { getSprite, unitSpriteKey } from "../sprite-atlas.js";
import type { UnitView, VisorState } from "../types.js";
import { drawOverheadStatusEmblem, jobText, resolveUnitStatus, taskProgressRatio, type UnitStatus } from "../unit-status-badge.js";
import { drawUnitVariantLayers, resolveUnitVisualState } from "../unit-visual-variants.js";
import { drawActionFx, drawRoute } from "./actions.js";
import type { BubbleAnchor } from "./bubbles.js";
import { type Frame, glow, type Tag } from "./marks.js";

/** Pixels per kilometre from which robots and buildings are drawn as pictures. */
export const SPRITE_PX_PER_KM = 19;

export type MapHit =
  | { readonly kind: "unit"; readonly unitId: string }
  | { readonly kind: "cluster"; readonly unitIds: readonly string[] }
  | { readonly kind: "structure"; readonly h3Index: string; readonly structureId: string }
  | { readonly kind: "landmark"; readonly h3Index: string };

/** What a tap at a place on the screen means. */
export interface HitArea {
  readonly x: number;
  readonly y: number;
  readonly r: number;
  readonly hit: MapHit;
}

export interface UnitsLayer {
  readonly anchors: Map<string, BubbleAnchor>;
  readonly hits: HitArea[];
  readonly tags: Tag[];
}

export interface UnitFocus {
  readonly selectedId: string | null;
  readonly hoveredId: string | null;
}

const VISOR_COLOR: Readonly<Record<VisorState, string>> = {
  active: "#2dd4bf", analyzing: "#a78bfa", "low-power": "#f59e0b", "sealed-standby": "#64748b", blackout: "#1e293b",
};

interface Pose {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly size: number;
  readonly selected: boolean;
  readonly hovered: boolean;
}

function drawBrackets(ctx: Canvas2DSink, { x, y, size }: Pose, color: string): void {
  const hw = size * 0.54; const top = y - size * 0.84; const bottom = y + size * 0.14; const arm = Math.max(6, size * 0.16);
  ctx.setStroke(color, 2);
  ctx.beginPath();
  for (const side of [-1, 1]) {
    ctx.moveTo(x + side * hw, top + arm); ctx.lineTo(x + side * hw, top); ctx.lineTo(x + side * (hw - arm), top);
    ctx.moveTo(x + side * hw, bottom - arm); ctx.lineTo(x + side * hw, bottom); ctx.lineTo(x + side * (hw - arm), bottom);
  }
  ctx.stroke();
}

function drawShadow(ctx: Canvas2DSink, unit: UnitView, { x, y, z, size, selected }: Pose): void {
  ctx.setFill("rgba(2, 4, 8, 0.45)");
  ctx.beginPath(); ctx.ellipse(x + size * 0.05, y + 4 * z, size * 0.4, size * 0.18, 0, 0, Math.PI * 2); ctx.fill();
  ctx.setStroke(selected ? "#fde047" : unit.color, selected ? 2.8 : 1.8);
  ctx.beginPath(); ctx.ellipse(x, y + 4 * z, size * 0.42, size * 0.19, 0, 0, Math.PI * 2); ctx.stroke();
}

/** A hard rim in a colour the ground never has, so the robot stands out anywhere. */
function drawRimmed(ctx: Canvas2DSink, sprite: object, { x, y, size, selected }: Pose): void {
  const left = x - size / 2; const top = y - size * 0.78;
  ctx.save();
  for (const [dx, dy] of [[2, 0], [-2, 0], [0, 2], [0, -2]] as const) {
    ctx.setShadow(selected ? "#fde047" : "#f1f5f9", 0, dx, dy);
    ctx.drawCanvasImage(sprite, left, top, size, size);
  }
  ctx.restore();
  ctx.drawCanvasImage(sprite, left, top, size, size);
}

function drawBody(frame: Frame, unit: UnitView, pose: Pose): void {
  const { ctx } = frame;
  const { x, y, z, size } = pose;
  const looks = resolveUnitVisualState(unit, false);
  glow(ctx, x, y - 6 * z, size * 0.72, pose.hovered ? "94, 234, 212" : "45, 212, 191", pose.hovered ? 0.34 : 0.2);
  drawShadow(ctx, unit, pose);
  const sprite = getSprite(unitSpriteKey(unit.loadout));
  if (sprite) {
    ctx.save();
    if (looks.powerTier === "blackout") ctx.setAlpha(0.62);
    drawRimmed(ctx, sprite, pose);
    ctx.restore();
  } else {
    ctx.setFill(unit.color);
    ctx.beginPath(); ctx.roundRect(x - 10 * z, y - 15 * z, 20 * z, 14 * z, 4 * z); ctx.fill();
    ctx.setFill(VISOR_COLOR[unit.visor]); ctx.fillRect(x - 6 * z, y - 11.5 * z, 12 * z, 4 * z);
  }
  drawUnitVariantLayers(ctx, looks, x, y, z, size, frame.timeMs, frame.still);
  if (pose.hovered) drawBrackets(ctx, pose, unit.belief.status === "AWAKENED" ? "#f87171" : "#5eead4");
}

/** Name and job when selected, name and trouble on an alert, the bare name while few are in view. */
function tagFor(unit: UnitView, status: UnitStatus, x: number, y: number, altY: number, selected: boolean, roomForNames: boolean): Tag[] {
  if (selected) {
    const progress = taskProgressRatio(unit);
    return [{
      x, y, altY, text: `${unit.callsign} · ${status.alert ? status.label : jobText(unit)}`, accent: status.quiet ? unit.color : status.border,
      priority: 100, ...(status.quiet ? {} : { icon: status.icon }), ...(progress === undefined ? {} : { progress }),
    }];
  }
  if (status.alert) return [{ x, y, altY, text: `${unit.callsign} · ${status.label}`, accent: status.border, priority: 90 }];
  return roomForNames ? [{ x, y, altY, text: unit.callsign, accent: unit.color, priority: 40 }] : [];
}

/** A healthy battery is not news: the bar shows on the robot in focus and on those running low. */
function drawBattery(ctx: Canvas2DSink, unit: UnitView, { x, y, z, size, selected, hovered }: Pose): void {
  const share = Math.max(0, Math.min(1, unit.batteryKwh / Math.max(1, unit.batteryMaxKwh)));
  if (share > 0.35 && !selected && !hovered) return;
  const w = Math.max(24, size * 0.52);
  ctx.setFill("rgba(2, 4, 8, 0.92)"); ctx.fillRect(x - w / 2 - 1, y + 8 * z - 1, w + 2, 5.5);
  ctx.setFill(share > 0.35 ? "#2dd4bf" : share > 0.18 ? "#f59e0b" : "#ef4444"); ctx.fillRect(x - w / 2, y + 8 * z, w * share, 3.5);
}

/** Robots in one cell stand in a loose ring instead of inside each other. */
export function slotOffset(index: number, count: number, size: number): { readonly x: number; readonly y: number } {
  if (count < 2) return { x: 0, y: 0 };
  const angle = (index / count) * Math.PI * 2 + Math.PI / 6;
  const r = size * (0.42 + Math.min(count, 8) * 0.06);
  return { x: Math.cos(angle) * r, y: Math.sin(angle) * r * 0.62 };
}

function groupByCell(units: readonly UnitView[]): Map<string, string[]> {
  const cells = new Map<string, string[]>();
  for (const u of units) cells.set(u.h3Index, [...(cells.get(u.h3Index) ?? []), u.unitId]);
  return cells;
}

interface Placed {
  readonly unit: UnitView;
  readonly x: number;
  readonly y: number;
}

/** Robots standing on the visible side and inside the picture. */
function placeUnits(frame: Frame, view: View, scene: MapScene, size: number): Placed[] {
  const cells = groupByCell(scene.world.units);
  return scene.world.units.flatMap((unit) => {
    if (unit.transit) return [];
    const p = project(view, unitSpot(unit, scene, frame.timeMs));
    if (!p.visible || p.x < -size || p.x > frame.width + size || p.y < -size || p.y > frame.height + size) return [];
    const mates = cells.get(unit.h3Index) ?? [];
    const off = size > 0 ? slotOffset(mates.indexOf(unit.unitId), mates.length, size) : { x: 0, y: 0 };
    return [{ unit, x: p.x + off.x, y: p.y + off.y }];
  });
}

function drawUnitRoute(frame: Frame, view: View, unit: UnitView, x: number, y: number, z: number): void {
  const task = unit.taskProgress;
  if (task?.tool !== "navigate" || !task.target) return;
  const leg = project(view, task.leg ?? task.target); const end = project(view, task.target);
  if (leg.visible && end.visible) drawRoute(frame, { x, y }, leg, end, z);
}

export function drawUnitsClose(frame: Frame, view: View, scene: MapScene, focus: UnitFocus, layer: UnitsLayer, pxPerKm: number): void {
  const z = Math.max(0.8, Math.min(1.5, pxPerKm / 32));
  const size = Math.max(50, Math.min(96, 62 * z)); const badge = Math.max(11, Math.min(14, 11 * z));
  const placed = placeUnits(frame, view, scene, size);
  const roomForNames = placed.length <= (frame.width < 700 ? 4 : 8);
  const front = (p: Placed): number => Number(p.unit.unitId === focus.hoveredId || p.unit.unitId === focus.selectedId);
  for (const { unit, x, y } of placed.sort((a, b) => front(a) - front(b) || a.y - b.y)) {
    const status = resolveUnitStatus(unit);
    const selected = unit.unitId === focus.selectedId; const hovered = unit.unitId === focus.hoveredId;
    const bob = frame.still || status.quiet ? 0 : Math.sin(frame.timeMs / 240 + x) * 1.2 * z;
    const pose: Pose = { x, y: y + bob, z, size: hovered ? size * 1.08 : size, selected, hovered };
    drawUnitRoute(frame, view, unit, x, y, z);
    drawActionFx(frame, unit, { x, y }, z);
    drawBody(frame, unit, pose);
    drawBattery(frame.ctx, unit, pose);
    const topY = y - size * 0.78 - (status.quiet ? 0 : badge + 3);
    if (!status.quiet) drawOverheadStatusEmblem(frame.ctx, status, x, y - size * 0.78, badge, frame.timeMs, frame.still, taskProgressRatio(unit));
    layer.tags.push(...tagFor(unit, status, x, y + 8 * z + 9, topY - 3, selected, roomForNames));
    layer.anchors.set(unit.unitId, { x, topY });
    layer.hits.push({ x, y: y - size * 0.32, r: size * 0.5, hit: { kind: "unit", unitId: unit.unitId } });
    frame.taken.push({ x: x - size * 0.36, y: y - size * 0.72, w: size * 0.72, h: size * 0.72 + 8 * z });
  }
}

const PIN_GATHER_PX = 30;

/** Pins that would touch are drawn as one, with a count. */
export function gatherPins(placed: readonly Placed[]): Placed[][] {
  const groups: Placed[][] = [];
  for (const p of placed) {
    const near = groups.find((g) => g[0] !== undefined && Math.hypot(g[0].x - p.x, g[0].y - p.y) < PIN_GATHER_PX);
    if (near) near.push(p); else groups.push([p]);
  }
  return groups;
}

function drawPin(frame: Frame, group: readonly Placed[], focus: UnitFocus, layer: UnitsLayer): void {
  const { ctx } = frame;
  const lead = group.find((p) => p.unit.unitId === focus.selectedId) ?? group.find((p) => resolveUnitStatus(p.unit).alert) ?? group[0];
  if (!lead) return;
  const { x, y, unit } = lead;
  const status = resolveUnitStatus(unit);
  const selected = unit.unitId === focus.selectedId;
  const r = group.length > 1 ? 11 : selected ? 8 : 6.5;
  glow(ctx, x, y, r * 3.2, status.alert ? "248, 113, 113" : "94, 234, 212", 0.42);
  if (status.alert && !frame.still) { ctx.setStroke(status.border, 1.6); ctx.beginPath(); ctx.arc(x, y, r + 3 + ((frame.timeMs / 60) % 12), 0, Math.PI * 2); ctx.stroke(); }
  ctx.setFill(unit.color); ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.setStroke(selected ? "#fde047" : "rgba(248, 250, 252, 0.95)", selected ? 2.6 : 1.6); ctx.stroke();
  if (group.length > 1) {
    ctx.setFont("bold 12px ui-sans-serif, system-ui, sans-serif"); ctx.setFill("#06080b");
    const text = String(group.length); ctx.fillText(text, x - ctx.measureTextWidth(text) / 2, y + 4.2);
  }
  frame.taken.push({ x: x - r - 2, y: y - r - 2, w: r * 2 + 4, h: r * 2 + 4 });
  layer.anchors.set(unit.unitId, { x, topY: y - r });
  layer.hits.push({ x, y, r: Math.max(20, r + 8), hit: group.length > 1 ? { kind: "cluster", unitIds: group.map((p) => p.unit.unitId) } : { kind: "unit", unitId: unit.unitId } });
  const text = group.length > 1 && !selected ? `${String(group.length)} robots` : `${unit.callsign}${status.alert ? ` · ${status.label}` : ""}`;
  layer.tags.push({ x, y: y + r + 6, altY: y - r - 6, text, accent: status.alert ? status.border : unit.color, priority: selected ? 100 : status.alert ? 90 : 50 });
}

export function drawUnitsFar(frame: Frame, view: View, scene: MapScene, focus: UnitFocus, layer: UnitsLayer): void {
  for (const group of gatherPins(placeUnits(frame, view, scene, 0))) drawPin(frame, group, focus, layer);
}
