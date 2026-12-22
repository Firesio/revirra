/** Robots on the ground, as pictures. */

import { project, type View } from "../camera.js";
import type { Canvas2DSink } from "../canvas-port.js";
import type { MapScene } from "../scene.js";
import { unitSpot } from "../scene.js";
import { getSprite, unitSpriteKey } from "../sprite-atlas.js";
import type { UnitView, VisorState } from "../types.js";
import { jobText, resolveUnitStatus, taskProgressRatio } from "../unit-status-badge.js";
import { drawUnitVariantLayers, resolveUnitVisualState } from "../unit-visual-variants.js";
import { drawActionFx, drawRoute } from "./actions.js";
import type { BubbleAnchor } from "./bubbles.js";
import { type Berth, berthsFor, cellScale, pictureBox, type Thing } from "./cell-layout.js";
import { type Frame, glow, type ScreenBox, type Tag } from "./marks.js";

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
  /** Buildings and ruins: names of towns keep off them. */
  readonly pictures: ScreenBox[];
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

function drawBody(frame: Frame, unit: UnitView, pose: Pose, alpha: number): void {
  const { ctx } = frame;
  const { x, y, z, size } = pose;
  const looks = resolveUnitVisualState(unit, false);
  glow(ctx, x, y - 6 * z, size * 0.72, pose.hovered ? "94, 234, 212" : "45, 212, 191", pose.hovered ? 0.34 : 0.2);
  drawShadow(ctx, unit, pose);
  const sprite = getSprite(unitSpriteKey(unit.loadout));
  if (sprite) {
    if (looks.powerTier === "blackout") ctx.setAlpha(0.62 * alpha);
    drawRimmed(ctx, sprite, pose);
    ctx.setAlpha(alpha);
  } else {
    ctx.setFill(unit.color);
    ctx.beginPath(); ctx.roundRect(x - 10 * z, y - 15 * z, 20 * z, 14 * z, 4 * z); ctx.fill();
    ctx.setFill(VISOR_COLOR[unit.visor]); ctx.fillRect(x - 6 * z, y - 11.5 * z, 12 * z, 4 * z);
  }
  drawUnitVariantLayers(ctx, looks, x, y, z, size, frame.timeMs, frame.still);
  if (pose.hovered) drawBrackets(ctx, pose, "#5eead4");
}

/** The name with the icon of its work; the job in words when selected. */
function tagFor(robot: PlacedRobot, pose: Pose, buildings: number): Tag {
  const { unit, crew } = robot;
  const status = resolveUnitStatus(unit);
  const progress = pose.selected ? taskProgressRatio(unit) : undefined;
  const name = crew.length > 1 ? `${unit.callsign} +${String(crew.length - 1)}` : unit.callsign;
  return {
    x: robot.x, y: robot.y + 8 * pose.z + 9, altY: robot.y - pose.size * 0.78 - 3, text: pose.selected ? `${name} · ${jobText(unit)}` : name,
    accent: unit.color, tint: status.border, priority: pose.selected ? 100 : status.urgent ? 60 : 40,
    ...(status.quiet ? {} : { icon: status.icon }), ...(progress === undefined ? {} : { progress }),
    ...(buildings > 0 ? { count: { icon: "house", text: String(buildings) } } : {}),
  };
}

/** A healthy battery is not news: the bar shows on the robot in focus and on those running low. */
function drawBattery(ctx: Canvas2DSink, unit: UnitView, { x, y, z, size, selected, hovered }: Pose): void {
  const share = Math.max(0, Math.min(1, unit.batteryKwh / Math.max(1, unit.batteryMaxKwh)));
  if (share > 0.35 && !selected && !hovered) return;
  const w = Math.max(24, size * 0.52);
  ctx.setFill("rgba(2, 4, 8, 0.92)"); ctx.fillRect(x - w / 2 - 1, y + 8 * z - 1, w + 2, 5.5);
  ctx.setFill(share > 0.35 ? "#2dd4bf" : share > 0.18 ? "#f59e0b" : "#ef4444"); ctx.fillRect(x - w / 2, y + 8 * z, w * share, 3.5);
}

export interface PlacedRobot extends Berth<Resident> {
  readonly unit: UnitView;
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly roomy: boolean;
}

interface Resident {
  readonly unitId: string;
  readonly isDriving: boolean;
  readonly unit: UnitView;
}

function groupByCell(units: readonly UnitView[]): Map<string, Resident[]> {
  const cells = new Map<string, Resident[]>();
  for (const unit of units) {
    if (unit.transit) continue;
    const resident = { unitId: unit.unitId, isDriving: unit.taskProgress?.tool === "navigate", unit };
    cells.set(unit.h3Index, [...(cells.get(unit.h3Index) ?? []), resident]);
  }
  return cells;
}

/** Robots on the visible side and inside the picture, each in its place in its cell. */
export function placeRobots(frame: Frame, view: View, scene: MapScene, selectedId: string | null): PlacedRobot[] {
  return [...groupByCell(scene.world.units).values()].flatMap((residents) => {
    const first = residents[0];
    if (!first) return [];
    const { roomy } = cellScale(first.unit, project(view, first.unit).pxPerKm);
    return berthsFor(residents, roomy, selectedId).flatMap((berth) => {
      const { unit } = berth.robot;
      const p = project(view, unitSpot(unit, scene, frame.timeMs));
      const { widthPx, robotPx: size } = cellScale(unit, p.pxPerKm);
      const x = p.x + berth.place.x * widthPx; const y = p.y + berth.place.y * widthPx;
      const isInside = p.visible && x > -size && x < frame.width + size && y > -size && y < frame.height + size;
      return isInside ? [{ ...berth, unit, x, y, size, roomy }] : [];
    });
  });
}

/** The way ahead of those driving, under everything that stands on the ground. */
export function drawRoutes(frame: Frame, view: View, robots: readonly PlacedRobot[]): void {
  for (const { unit, x, y, size } of robots) {
    const task = unit.taskProgress;
    if (task?.tool !== "navigate" || !task.target) continue;
    const leg = project(view, task.leg ?? task.target); const end = project(view, task.target);
    if (leg.visible && end.visible) drawRoute(frame, { x, y }, leg, end, size / UNIT_PX);
  }
}

/** Marks drawn with a robot are sized for a picture this wide. */
const UNIT_PX = 62;

/** The robots as things to draw. Their names, bubbles and touch areas are noted at once. */
export function robotThings(frame: Frame, scene: MapScene, robots: readonly PlacedRobot[], focus: UnitFocus, layer: UnitsLayer): Thing[] {
  return robots.map((robot) => {
    const { unit, x, y, roomy } = robot;
    const selected = unit.unitId === focus.selectedId; const hovered = unit.unitId === focus.hoveredId;
    const size = robot.size * (hovered ? 1.08 : 1); const z = robot.size / UNIT_PX;
    const bob = frame.still || resolveUnitStatus(unit).quiet ? 0 : Math.sin(frame.timeMs / 240 + x) * 1.2 * z;
    const pose: Pose = { x, y: y + bob, z, size, selected, hovered };
    layer.tags.push(tagFor(robot, pose, roomy ? 0 : scene.ground.get(unit.h3Index)?.structures.length ?? 0));
    layer.anchors.set(unit.unitId, { x, topY: y - size * 0.78 - 3 });
    for (const mate of robot.crew) layer.hits.push({ x, y: y - size * 0.32, r: Math.max(20, size * 0.5), hit: { kind: "unit", unitId: mate.unitId } });
    const box = pictureBox(x, y, robot.size);
    frame.taken.push({ ...box, h: box.h + 8 * z });
    const draw = (alpha: number): void => { drawActionFx(frame, unit, { x, y }, z); drawBody(frame, unit, pose, alpha); drawBattery(frame.ctx, unit, pose); };
    return { depth: y, box, isFocus: selected, draw };
  });
}
