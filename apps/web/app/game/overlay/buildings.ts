/**
 * What robots built. It has to stand out from everything that was there before them, so each building
 * stands on a plate with a rim in the colour of its owner, and shows by that rim how it is doing:
 * filling up while it is built, lit while it works, grey while it stands still, broken when it is worn.
 */

import type { Canvas2DSink } from "../canvas-port.js";
import { drawIcon } from "../icons.js";
import { type AnimSheet, drawSpriteFrame, getAnimSheet, getSprite, structureAnimKey, structureSpriteKey } from "../sprite-atlas.js";
import { NEEDS_SUN } from "../structure-facts.js";
import type { StructureTemplate, StructureView } from "../types.js";
import { drawFx, type FxSpot } from "./building-fx.js";
import { type Frame, glow } from "./marks.js";

/** Shares of the picture: how high the middle of its base lies, where it begins at the top, and how wide the base is. */
interface Shape {
  readonly foot: number;
  readonly top: number;
  readonly width: number;
}

const SHAPE: Readonly<Partial<Record<StructureTemplate, Shape>>> = {
  auto_digger: { foot: 0.64, top: 0.2, width: 0.8 }, battery_bank: { foot: 0.64, top: 0.16, width: 0.82 }, geothermal_tap: { foot: 0.62, top: 0.15, width: 0.9 },
  parts_workshop: { foot: 0.68, top: 0.12, width: 0.8 }, power_line: { foot: 0.82, top: 0.05, width: 0.54 }, radio_relay: { foot: 0.76, top: 0.04, width: 0.8 },
  seed_bed: { foot: 0.62, top: 0.17, width: 0.9 }, sensor_mast: { foot: 0.84, top: 0.04, width: 0.46 }, shelter_repair_bay: { foot: 0.6, top: 0.18, width: 0.82 },
  slag_burner: { foot: 0.72, top: 0.06, width: 0.88 }, soil_neutralizer: { foot: 0.7, top: 0.12, width: 0.86 }, solar_pad: { foot: 0.81, top: 0.04, width: 0.66 },
  filter_tower: { foot: 0.9, top: 0.04, width: 0.3 }, pod_shell: { foot: 0.58, top: 0.17, width: 0.82 },
  storage_depot: { foot: 0.57, top: 0.19, width: 0.82 }, water_condenser: { foot: 0.84, top: 0.04, width: 0.5 }, wind_turbine: { foot: 0.8, top: 0.04, width: 0.66 },
};

/** For a picture nobody has measured yet. */
const ANY_SHAPE: Shape = { foot: 0.72, top: 0.1, width: 0.8 };

/** The rim of the plate stands out by this much around the base. */
const RIM = 0.56;
const FLAT = 0.46;
/** World minutes for which a finished building shines: one real minute. */
const NEW_FOR_MIN = 12;
const WORN_BELOW_PCT = 60;
const STILL = "#64748b";
const SELECTED = "#fde047";
const TIER_COLOR = { 1: "#cbd5e1", 2: "#38bdf8", 3: "#f59e0b" } as const;
const NO_OWNER = "#cbd5e1";

export interface BuildingPose {
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly alpha: number;
  readonly isHovered: boolean;
  /** Its panel is open. */
  readonly isSelected: boolean;
  /** Somebody is at work on it right now. */
  readonly isWorkedOn: boolean;
  readonly epochMin: number;
}

export function isNew({ status, builtAtMin }: StructureView, epochMin: number): boolean {
  return status === "OPERATIONAL" && builtAtMin !== undefined && epochMin >= builtAtMin && epochMin - builtAtMin < NEW_FOR_MIN;
}

export function buildingColor(st: StructureView): string {
  return st.color ?? NO_OWNER;
}

export function shapeOf(template: StructureTemplate): Shape {
  return SHAPE[template] ?? ANY_SHAPE;
}

/** How far above its foot a building reaches. */
export function buildingHeight(template: StructureTemplate, size: number): number {
  const { foot, top } = shapeOf(template);
  return (foot - top) * size;
}

/** How far below its foot the plate reaches. */
export function plateDepth(template: StructureTemplate, size: number): number {
  return shapeOf(template).width * RIM * FLAT * size;
}

function ring(ctx: Canvas2DSink, { x, y }: BuildingPose, rx: number, from = 0, to = Math.PI * 2): void {
  ctx.beginPath(); ctx.ellipse(x, y, rx, rx * FLAT, 0, from, to); ctx.stroke();
}

/** What the rim says: how far the work is, or whether the building runs. */
function drawRim(ctx: Canvas2DSink, st: StructureView, pose: BuildingPose, rx: number): void {
  const width = Math.max(1.8, pose.size * 0.03) * (pose.isHovered ? 1.5 : 1);
  const color = buildingColor(st);
  if (st.status === "IN_PROGRESS") {
    ctx.setStroke("rgba(148, 163, 184, 0.5)", width); ring(ctx, pose, rx);
    ctx.setStroke(color, width * 1.3);
    // From the front, where the building does not hide it.
    ring(ctx, pose, rx, Math.PI / 2, Math.PI / 2 + Math.PI * 2 * Math.max(0.03, st.progressPct / 100));
    return;
  }
  const isBroken = st.status === "FAULTED";
  ctx.setStroke(isBroken ? "#f87171" : st.isIdle ? STILL : color, width);
  if (isBroken || st.integrityPct < WORN_BELOW_PCT) ctx.setLineDash([rx * 0.3, rx * 0.18]);
  ring(ctx, pose, rx);
  ctx.setLineDash([]);
}

function drawPlate(ctx: Canvas2DSink, st: StructureView, pose: BuildingPose, rx: number): void {
  const { x, y, size } = pose;
  ctx.setFill("rgba(2, 4, 8, 0.42)");
  ctx.beginPath(); ctx.ellipse(x, y + size * 0.035, rx * 1.1, rx * FLAT * 1.14, 0, 0, Math.PI * 2); ctx.fill();
  ctx.setFill("#1c2229");
  ctx.beginPath(); ctx.ellipse(x, y, rx, rx * FLAT, 0, 0, Math.PI * 2); ctx.fill();
  const isRunning = st.status === "OPERATIONAL" && st.isIdle !== true;
  if (isRunning) {
    ctx.save(); ctx.translate(x, y); ctx.scale(1, FLAT);
    ctx.setRadialGradientFill(0, 0, rx * 0.3, 0, 0, rx * 1.3, [{ offset: 0, color: `${buildingColor(st)}77` }, { offset: 1, color: `${buildingColor(st)}00` }]);
    ctx.beginPath(); ctx.arc(0, 0, rx * 1.3, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  drawRim(ctx, st, pose, rx);
}

/** One small light on the front of the plate for each refit. */
function drawTier(ctx: Canvas2DSink, { tier }: StructureView, { x, y, size }: BuildingPose, rx: number): void {
  if (tier < 2) return;
  const r = Math.max(1.6, size * 0.022);
  for (let i = 0; i < tier; i += 1) {
    ctx.setFill("#06080b"); ctx.beginPath(); ctx.arc(x + (i - (tier - 1) / 2) * r * 3.4, y + rx * FLAT, r * 1.6, 0, Math.PI * 2); ctx.fill();
    ctx.setFill(TIER_COLOR[tier]); ctx.beginPath(); ctx.arc(x + (i - (tier - 1) / 2) * r * 3.4, y + rx * FLAT, r, 0, Math.PI * 2); ctx.fill();
  }
}

interface Picture {
  readonly still: object | null;
  readonly sheet: AnimSheet | null;
}

/** The finished shape as a shadow of what is to come, and as much of it as stands already. */
function drawSite(frame: Frame, st: StructureView, picture: Picture, pose: BuildingPose, shape: Shape): void {
  const { ctx } = frame;
  const { x, y, size, alpha } = pose;
  const left = x - size / 2; const top = y - size * shape.foot;
  ctx.setAlpha(alpha * 0.3);
  drawSpriteFrame(ctx, null, picture.still, left, top, size, size, 0, true, 1);
  ctx.setAlpha(alpha);
  const bottom = y + size * shape.width * 0.3;
  const edge = bottom - (bottom - (top + size * shape.top)) * Math.min(1, 0.12 + 0.88 * (st.progressPct / 100));
  ctx.save();
  ctx.beginPath(); ctx.moveTo(left, edge); ctx.lineTo(left + size, edge); ctx.lineTo(left + size, bottom); ctx.lineTo(left, bottom); ctx.closePath(); ctx.clip();
  drawSpriteFrame(ctx, null, picture.still, left, top, size, size, 0, true, 1);
  ctx.restore();
  drawScaffold(frame, pose, shape, edge);
}

/** Two posts and the beam the work has reached. It is lit and throws sparks only while somebody builds. */
function drawScaffold(frame: Frame, { x, y, size, isWorkedOn }: BuildingPose, { width }: Shape, edge: number): void {
  const { ctx, timeMs, still } = frame;
  const half = size * width * 0.52; const head = edge - size * 0.06;
  ctx.setStroke(isWorkedOn ? "#fbbf24" : "rgba(203, 213, 225, 0.6)", Math.max(1.2, size * 0.014));
  ctx.beginPath();
  ctx.moveTo(x - half, y); ctx.lineTo(x - half, head); ctx.moveTo(x + half, y); ctx.lineTo(x + half, head);
  ctx.moveTo(x - half, edge); ctx.lineTo(x + half, edge);
  ctx.stroke();
  if (!isWorkedOn) return;
  const along = still ? 0.2 : Math.sin(timeMs / 900) * 0.7;
  const flicker = still ? 0.8 : 0.55 + 0.45 * Math.abs(Math.sin(timeMs / 70) * Math.sin(timeMs / 113));
  glow(ctx, x + half * along, edge, size * 0.13, "254, 240, 138", flicker);
}

/** The moment it is finished: warm light behind it and a ring that runs outwards. */
function drawArrival({ ctx, timeMs, still }: Frame, st: StructureView, pose: BuildingPose, rx: number): void {
  glow(ctx, pose.x, pose.y - pose.size * 0.25, pose.size * 0.85, "254, 243, 199", still ? 0.5 : 0.45 + 0.15 * Math.sin(timeMs / 400));
  const share = still ? 0.4 : (timeMs / 1600) % 1;
  ctx.setStroke(buildingColor(st), 2.4 * (1 - share) + 0.4);
  ring(ctx, pose, rx * (1 + share * 0.9));
}

/** What needs somebody: out of order, or without power. What lives on the sun is only waiting for it at night. */
function drawTrouble(ctx: Canvas2DSink, st: StructureView, { x, y, size }: BuildingPose): void {
  const isBroken = st.status === "FAULTED";
  if (!isBroken && !(st.isIdle && !NEEDS_SUN.has(st.template))) return;
  const r = Math.max(8, size * 0.095); const at = { x: x + size * 0.3, y: y - buildingHeight(st.template, size) * 0.82 };
  ctx.setFill("rgba(6, 8, 11, 0.88)"); ctx.beginPath(); ctx.arc(at.x, at.y, r, 0, Math.PI * 2); ctx.fill();
  ctx.setStroke(isBroken ? "#f87171" : "#94a3b8", 1.3); ctx.stroke();
  drawIcon(ctx, isBroken ? "alert" : "unpowered", at.x, at.y, r * 1.25, isBroken ? "#f87171" : "#cbd5e1");
}

/** Flat on the ground, so that pods and robots stand on it. */
function drawPad(frame: Frame, st: StructureView, { x, y, size, isSelected }: BuildingPose): void {
  const { ctx } = frame; const rx = size * 0.42;
  ctx.setFill("rgba(38, 42, 48, 0.92)"); ctx.setStroke(isSelected ? SELECTED : "#fdba74", isSelected ? 3 : 2);
  ctx.beginPath(); ctx.ellipse(x, y, rx, size * 0.24, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.setStroke("rgba(253, 186, 116, 0.7)", 1.4);
  ctx.beginPath(); ctx.ellipse(x, y, size * 0.2, size * 0.11, 0, 0, Math.PI * 2);
  ctx.moveTo(x - rx, y); ctx.lineTo(x + rx, y); ctx.stroke();
  if (st.status === "OPERATIONAL") drawFx("over", frame, { x, y, top: y, size, rx }, st);
}

/** The building somebody opened stands in a bright ring. */
function drawSelection({ ctx, timeMs, still }: Frame, pose: BuildingPose, rx: number): void {
  const breath = still ? 1 : 1 + 0.04 * Math.sin(timeMs / 320);
  glow(ctx, pose.x, pose.y, rx * 1.6, "253, 224, 71", 0.28);
  ctx.setStroke(SELECTED, 2.6); ring(ctx, pose, rx * 1.26 * breath);
}

export function drawBuilding(frame: Frame, st: StructureView, pose: BuildingPose): void {
  const { ctx } = frame;
  const key = structureSpriteKey(st.template);
  if (!key) { drawPad(frame, st, pose); return; }
  const shape = shapeOf(st.template); const rx = pose.size * shape.width * RIM;
  const isRunning = st.status === "OPERATIONAL" && st.isIdle !== true;
  const spot: FxSpot = { x: pose.x, y: pose.y, top: pose.y - buildingHeight(st.template, pose.size), size: pose.size, rx };
  if (isNew(st, pose.epochMin)) drawArrival(frame, st, pose, rx);
  if (pose.isSelected) drawSelection(frame, pose, rx);
  drawPlate(ctx, st, pose, rx);
  if (isRunning) drawFx("under", frame, spot, st);
  const animKey = isRunning ? structureAnimKey(st.template) : null;
  const picture: Picture = { still: getSprite(key), sheet: animKey ? getAnimSheet(animKey) : null };
  if (st.status === "IN_PROGRESS") {
    drawSite(frame, st, picture, pose, shape);
  } else {
    // What stands still is dimmer than what runs, and shows its dark plate through.
    ctx.setAlpha(pose.alpha * (isRunning ? 1 : 0.68));
    drawSpriteFrame(ctx, picture.sheet, picture.still, pose.x - pose.size / 2, pose.y - pose.size * shape.foot, pose.size, pose.size, frame.timeMs, frame.still, pose.isHovered ? 1.7 : 1);
    ctx.setAlpha(pose.alpha);
  }
  if (isRunning) drawFx("over", frame, spot, st);
  drawTier(ctx, st, pose, rx);
  drawTrouble(ctx, st, pose);
}
