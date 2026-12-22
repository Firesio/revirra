import type { Canvas2DSink } from "./canvas-port.js";
import { isSunUp } from "./display-format.js";
import { computeActiveUnitWorldPos, drawUnitActionFx } from "./renderer-action-fx.js";
import { drawWarmNightGlow } from "./renderer-fx.js";
import { type CameraState, computeUnitSlotOffset, getUnitScreenPoint, worldToScreen } from "./renderer-geometry.js";
import type { BubbleAnchor } from "./renderer-bubbles.js";
import type { FloatingLabelItem, ScreenBox } from "./renderer-labels.js";
import { getSprite, unitSpriteKey } from "./sprite-atlas.js";
import type { MapHexCell, SectorBootstrap, UnitView, VisorState } from "./types.js";
import { drawOverheadStatusEmblem, jobText, resolveUnitStatus, taskProgressRatio, type UnitStatus } from "./unit-status-badge.js";
import { drawUnitVariantLayers, resolveUnitVisualState } from "./unit-visual-variants.js";
import { nameLimit } from "./view-scale.js";

function visorColor(visor: VisorState): string {
  if (visor === "alert") return "#ef4444";
  if (visor === "low-power") return "#f59e0b";
  if (visor === "sealed-standby") return "#64748b";
  if (visor === "blackout") return "#1e293b";
  if (visor === "analyzing") return "#a78bfa";
  return "#2dd4bf";
}

function drawTargetingBrackets(ctx: Canvas2DSink, x: number, y: number, sz: number, color: string): void {
  const hw = sz * 0.54; const top = y - sz * 0.84; const bot = y + sz * 0.14; const arm = Math.max(6, sz * 0.16);
  ctx.setStroke(color, 2);
  ctx.beginPath();
  ctx.moveTo(x - hw, top + arm); ctx.lineTo(x - hw, top); ctx.lineTo(x - hw + arm, top);
  ctx.moveTo(x + hw - arm, top); ctx.lineTo(x + hw, top); ctx.lineTo(x + hw, top + arm);
  ctx.moveTo(x - hw, bot - arm); ctx.lineTo(x - hw, bot); ctx.lineTo(x - hw + arm, bot);
  ctx.moveTo(x + hw - arm, bot); ctx.lineTo(x + hw, bot); ctx.lineTo(x + hw, bot - arm);
  ctx.stroke();
}

interface MechPose {
  readonly x: number; readonly y: number; readonly z: number; readonly sz: number;
  readonly selected: boolean; readonly hovered: boolean; readonly isNight: boolean;
  readonly timeMs: number; readonly reducedMotion: boolean;
}

function drawGroundContact(ctx: Canvas2DSink, unit: UnitView, p: MechPose): void {
  const { x, y, z, sz } = p;
  ctx.setFill("rgba(2, 4, 8, 0.4)");
  ctx.beginPath(); ctx.ellipse(x + sz * 0.07, y + 5 * z, sz * 0.46, sz * 0.2, 0, 0, Math.PI * 2); ctx.fill();
  ctx.setFill("rgba(2, 4, 8, 0.62)");
  ctx.beginPath(); ctx.ellipse(x, y + 4 * z, sz * 0.34, sz * 0.15, 0, 0, Math.PI * 2); ctx.fill();
  ctx.setStroke(p.selected ? "#fde047" : unit.accentColor, p.selected ? 2.8 : 1.6);
  ctx.beginPath(); ctx.ellipse(x, y + 4 * z, sz * 0.42, sz * 0.19, 0, 0, Math.PI * 2); ctx.stroke();
}

/** A hard rim in a colour the ground never has, so the robot stands out on any biome. */
function drawRimmedSprite(ctx: Canvas2DSink, sprite: object, x: number, y: number, sz: number, rim: string): void {
  const left = x - sz / 2; const top = y - sz * 0.78;
  if (ctx.setShadow) {
    ctx.save?.();
    for (const [dx, dy] of [[2, 0], [-2, 0], [0, 2], [0, -2]] as const) {
      ctx.setShadow(rim, 0, dx, dy);
      ctx.drawCanvasImage?.(sprite, left, top, sz, sz);
    }
    ctx.restore?.();
  }
  ctx.drawCanvasImage?.(sprite, left, top, sz, sz);
}

function drawMechBody(ctx: Canvas2DSink, unit: UnitView, cell: MapHexCell | undefined, dayPhase: number, p: MechPose): void {
  const { x, z, timeMs, reducedMotion } = p;
  const drawSz = p.hovered ? p.sz * 1.1 : p.sz;
  const dy = p.hovered ? p.y - 3 * z : p.y;
  const vs = resolveUnitVisualState(unit, cell, dayPhase);
  if (p.isNight || p.hovered) drawWarmNightGlow(ctx, x, dy - 6 * z, drawSz * 0.72, p.hovered ? "rgba(94, 234, 212, 0.34)" : "rgba(45, 212, 191, 0.24)");
  drawGroundContact(ctx, unit, p);
  const sprite = getSprite(unitSpriteKey(unit.loadout));
  if (sprite && ctx.drawCanvasImage) {
    ctx.save?.();
    if (vs.powerTier === "blackout") ctx.setAlpha?.(0.62);
    drawRimmedSprite(ctx, sprite, x, dy, drawSz, p.selected ? "#fde047" : "#f1f5f9");
    ctx.restore?.();
    if (unit.activeTask !== "idle" && !reducedMotion && Math.floor(timeMs / 130) % 2 === 0) {
      ctx.setFill(unit.loadout === "BUILDER" ? "#7dd3fc" : "#fde047");
      ctx.beginPath(); ctx.arc(x + drawSz * 0.2, dy - drawSz * 0.28, 2.8 * z, 0, Math.PI * 2); ctx.fill();
    }
  } else {
    ctx.setFill(unit.accentColor);
    ctx.beginPath(); ctx.roundRect(x - 10 * z, dy - 15 * z, 20 * z, 14 * z, 4 * z); ctx.fill();
    ctx.setFill(visorColor(unit.visor)); ctx.fillRect(x - 6 * z, dy - 11.5 * z, 12 * z, 4 * z);
  }
  drawUnitVariantLayers(ctx, vs, x, dy, z, drawSz, timeMs, reducedMotion);
  if (p.hovered) drawTargetingBrackets(ctx, x, dy, drawSz, unit.belief?.status === "AWAKENED" ? "#f87171" : "#5eead4");
}

/** One line under the robot: name and job when selected, name and trouble on an alert, the bare name while few are in view. */
function queueUnitLabel(unit: UnitView, status: UnitStatus, x: number, y: number, altY: number, selected: boolean, roomForNames: boolean, labels: FloatingLabelItem[]): void {
  if (selected) {
    const progress = taskProgressRatio(unit);
    labels.push({
      x, y, altY, text: `${unit.callsign} · ${status.alert ? status.label : jobText(unit)}`, ...(status.quiet ? {} : { icon: status.icon }), accent: status.quiet ? unit.accentColor : status.border,
      bg: "rgba(7, 10, 15, 0.94)", textColor: "#f8fafc", priority: 100, ...(progress !== undefined ? { progressPct: progress } : {}),
    });
  } else if (status.alert) {
    labels.push({ x, y, altY, text: `${unit.callsign} · ${status.label}`, accent: status.border, bg: status.bg, textColor: status.textColor, priority: 90 });
  } else if (roomForNames) {
    labels.push({ x, y, altY, text: unit.callsign, accent: unit.accentColor, bg: "rgba(7, 10, 15, 0.86)", textColor: "#f8fafc", priority: 40 });
  }
}

/** A healthy battery is not news: the bar shows on the robot in focus and on those running low. */
function drawBatteryBar(ctx: Canvas2DSink, unit: UnitView, x: number, y: number, sz: number, focused: boolean): void {
  const ratio = Math.max(0, Math.min(1, unit.batteryKwh / Math.max(1, unit.batteryMaxKwh)));
  if (ratio > 0.35 && !focused) return;
  const w = Math.max(24, sz * 0.52);
  ctx.setFill("rgba(2, 4, 8, 0.92)"); ctx.fillRect(x - w / 2 - 1, y - 1, w + 2, 5.5);
  ctx.setFill(ratio > 0.35 ? "#2dd4bf" : ratio > 0.18 ? "#f59e0b" : "#ef4444"); ctx.fillRect(x - w / 2, y, w * ratio, 3.5);
}

function countInView(units: readonly UnitView[], camera: CameraState, width: number, height: number): number {
  return units.filter((u) => {
    const p = getUnitScreenPoint(u, camera, width, height);
    return p.x > 0 && p.x < width && p.y > 0 && p.y < height;
  }).length;
}

export interface UnitsLayerOptions {
  readonly selectedUnitId: string | null;
  readonly hoveredUnitId: string | null;
  readonly timeMs: number;
  readonly reducedMotion: boolean;
  readonly labels: FloatingLabelItem[];
}

export interface UnitsLayer {
  /** Where each robot's bubble should point. */
  readonly anchors: Map<string, BubbleAnchor>;
  readonly bodies: ScreenBox[];
}

export function drawUnitsLayer(ctx: Canvas2DSink, state: SectorBootstrap, camera: CameraState, width: number, height: number, opts: UnitsLayerOptions): UnitsLayer {
  const { selectedUnitId, hoveredUnitId, timeMs, reducedMotion } = opts;
  const isNight = !isSunUp(state.dayPhase);
  const z = camera.zoom;
  const sz = Math.max(52, Math.min(96, 62 * z));
  const badgeR = Math.max(11, Math.min(14, 11 * z));
  const anchors = new Map<string, BubbleAnchor>();
  const bodies: ScreenBox[] = [];
  const roomForNames = countInView(state.units, camera, width, height) <= nameLimit(width);
  const front = (u: UnitView): number => Number(u.unitId === hoveredUnitId || u.unitId === selectedUnitId);
  for (const unit of [...state.units].sort((a, b) => front(a) - front(b) || a.r - b.r)) {
    const wPos = computeActiveUnitWorldPos(unit, state, timeMs, reducedMotion);
    const s = worldToScreen(wPos.x, wPos.y, camera, width, height);
    const off = computeUnitSlotOffset(unit, state.units, z);
    const x = s.x + off.x; const y = s.y - 10 * z + off.y;
    const status = resolveUnitStatus(unit);
    const bob = reducedMotion || status.quiet ? 0 : Math.sin(timeMs / 240 + unit.q) * 1.4 * z;
    const selected = unit.unitId === selectedUnitId;
    drawUnitActionFx(ctx, unit, state, camera, x, y, width, height, timeMs, reducedMotion);
    drawMechBody(ctx, unit, state.cells.find((c) => c.h3Index === unit.h3Index), state.dayPhase, { x, y: y + bob, z, sz, selected, hovered: unit.unitId === hoveredUnitId, isNight, timeMs, reducedMotion });
    drawBatteryBar(ctx, unit, x, y + 8 * z, sz, selected || unit.unitId === hoveredUnitId);
    const topY = y - sz * 0.78 - (status.quiet ? 0 : badgeR + 3);
    queueUnitLabel(unit, status, x, y + 8 * z + 22, topY - 14, selected, roomForNames, opts.labels);
    if (!status.quiet) drawOverheadStatusEmblem(ctx, status, x, y - sz * 0.78 + bob * 0.4, badgeR, timeMs, reducedMotion, taskProgressRatio(unit));
    bodies.push({ x: x - sz * 0.36, y: y - sz * 0.72, w: sz * 0.72, h: sz * 0.72 + 8 * z });
    anchors.set(unit.unitId, { x, topY });
  }
  return { anchors, bodies };
}
