import type { Canvas2DSink } from "./canvas-port.js";
import { axialToWorld, type CameraState, computeUnitSlotOffset, worldToScreen } from "./renderer-geometry.js";
import type { SectorBootstrap, UnitView } from "./types.js";
import { getInterpolatedUnitWorldPos } from "./unit-motion.js";
import { taskTool } from "./unit-status-badge.js";

export function computeActiveUnitWorldPos(
  unit: UnitView,
  state: SectorBootstrap,
  timeMs: number,
  reducedMotion: boolean,
): { readonly x: number; readonly y: number } {
  const base = getInterpolatedUnitWorldPos(unit, timeMs, reducedMotion);
  const tp = unit.taskProgress;
  if (!tp || tp.tool !== "navigate" || !tp.targetH3 || tp.totalMin <= 0) return base;
  const destCell = state.cells.find((c) => c.h3Index === tp.targetH3);
  if (!destCell) return base;
  const dest = axialToWorld(destCell.q, destCell.r);
  const progress = Math.max(0.05, Math.min(0.92, 1 - tp.remainingMin / tp.totalMin));
  return { x: base.x + (dest.x - base.x) * progress, y: base.y + (dest.y - base.y) * progress };
}

function drawNavigateFx(ctx: Canvas2DSink, unit: UnitView, state: SectorBootstrap, camera: CameraState, ux: number, uy: number, width: number, height: number, timeMs: number, reducedMotion: boolean): void {
  const targetH3 = unit.taskProgress?.targetH3;
  if (!targetH3) return;
  const destCell = state.cells.find((c) => c.h3Index === targetH3);
  if (!destCell) return;
  const dw = axialToWorld(destCell.q, destCell.r);
  const ds = worldToScreen(dw.x, dw.y, camera, width, height);
  const z = camera.zoom;
  ctx.save?.();
  ctx.setStroke("rgba(45, 212, 191, 0.72)", 2);
  ctx.setLineDash?.([6, 5]);
  ctx.beginPath(); ctx.moveTo(ux, uy); ctx.lineTo(ds.x, ds.y - 12 * z); ctx.stroke();
  ctx.setLineDash?.([]);
  const pulse = reducedMotion ? 10 : 8 + ((timeMs / 90) % 8);
  ctx.setStroke("rgba(45, 212, 191, 0.85)", 1.6);
  ctx.beginPath(); ctx.ellipse(ds.x, ds.y - 10 * z, pulse * z, pulse * 0.52 * z, 0, 0, Math.PI * 2); ctx.stroke();
  if (!reducedMotion) {
    const t = (timeMs / 800) % 1;
    ctx.setFill("rgba(214, 196, 168, 0.45)");
    ctx.beginPath(); ctx.arc(ux - (ds.x - ux) * 0.08 * t, uy + 4 * z, (3 + 4 * t) * z, 0, Math.PI * 2); ctx.fill();
  }
  ctx.restore?.();
}

function drawBeamAndSparks(ctx: Canvas2DSink, x: number, y: number, z: number, color: string, sparkColor: string, timeMs: number, reducedMotion: boolean): void {
  const pulse = reducedMotion ? 1 : 0.75 + 0.25 * Math.sin(timeMs / 75);
  ctx.setStroke(color, (2.4 * pulse) * z);
  ctx.beginPath(); ctx.moveTo(x + 9 * z, y - 14 * z); ctx.lineTo(x + 15 * z, y + 3 * z); ctx.stroke();
  if (reducedMotion) return;
  ctx.setFill(sparkColor);
  for (let i = 0; i < 5; i += 1) {
    const p = ((timeMs / 420 + i * 0.21) % 1);
    const sx = x + 15 * z + Math.cos(i * 1.4) * p * 14 * z;
    const sy = y + 2 * z - p * 16 * z + p * p * 14 * z;
    ctx.fillRect(sx, sy, 2.2 * z, 2.2 * z);
  }
}

function drawBuildFx(ctx: Canvas2DSink, x: number, y: number, z: number, timeMs: number, reducedMotion: boolean): void {
  const r = (reducedMotion ? 16 : 15 + Math.sin(timeMs / 180) * 2) * z;
  ctx.setStroke("rgba(56, 189, 248, 0.78)", 1.6);
  ctx.beginPath(); ctx.ellipse(x + 14 * z, y - 2 * z, r, r * 0.52, 0, 0, Math.PI * 2); ctx.stroke();
  if (!reducedMotion && Math.floor(timeMs / 95) % 2 === 0) {
    ctx.setStroke("rgba(186, 230, 253, 0.95)", 2.2 * z);
    ctx.beginPath(); ctx.moveTo(x + 5 * z, y - 16 * z); ctx.lineTo(x + 15 * z, y - 6 * z); ctx.stroke();
    ctx.setFill("#e0f2fe");
    ctx.beginPath(); ctx.arc(x + 15 * z, y - 6 * z, 3.6 * z, 0, Math.PI * 2); ctx.fill();
  }
}

function drawSurveyFx(ctx: Canvas2DSink, x: number, y: number, z: number, timeMs: number, reducedMotion: boolean): void {
  const count = reducedMotion ? 1 : 2;
  for (let i = 0; i < count; i += 1) {
    const p = reducedMotion ? 0.55 : ((timeMs / 1400 + i * 0.5) % 1);
    ctx.setStroke(`rgba(45, 212, 191, ${(1 - p).toFixed(2)})`, 2);
    ctx.beginPath(); ctx.ellipse(x, y, (14 + p * 74) * z, (8 + p * 42) * z, 0, 0, Math.PI * 2); ctx.stroke();
  }
}

function drawGiveFx(ctx: Canvas2DSink, unit: UnitView, state: SectorBootstrap, camera: CameraState, ux: number, uy: number, width: number, height: number, timeMs: number, reducedMotion: boolean): void {
  const peer = state.units.find((u) => u.unitId !== unit.unitId && u.h3Index === unit.h3Index);
  if (!peer) return;
  const pw = axialToWorld(peer.q, peer.r);
  const ps = worldToScreen(pw.x, pw.y, camera, width, height);
  const po = computeUnitSlotOffset(peer, state.units, camera.zoom);
  const tx = ps.x + po.x; const ty = ps.y - 16 * camera.zoom + po.y;
  const z = camera.zoom;
  ctx.save?.();
  ctx.setStroke("rgba(251, 191, 36, 0.7)", 1.6);
  ctx.setLineDash?.([4, 4]);
  ctx.beginPath(); ctx.moveTo(ux, uy - 10 * z); ctx.lineTo(tx, ty - 10 * z); ctx.stroke();
  ctx.setLineDash?.([]);
  const t = reducedMotion ? 0.5 : (timeMs / 950) % 1;
  const cx = ux + (tx - ux) * t;
  const cy = uy - 10 * z + (ty - uy) * t - Math.sin(t * Math.PI) * 28 * z;
  ctx.setFill("rgba(245, 158, 11, 0.3)"); ctx.beginPath(); ctx.arc(cx, cy, 8 * z, 0, Math.PI * 2); ctx.fill();
  ctx.setFill("#f59e0b"); ctx.fillRect(cx - 4.5 * z, cy - 4 * z, 9 * z, 7.5 * z);
  ctx.setStroke("#fef3c7", 1.2); ctx.strokeRect(cx - 4.5 * z, cy - 4 * z, 9 * z, 7.5 * z);
  ctx.restore?.();
}

export function drawUnitActionFx(
  ctx: Canvas2DSink,
  unit: UnitView,
  state: SectorBootstrap,
  camera: CameraState,
  ux: number,
  uy: number,
  width: number,
  height: number,
  timeMs: number,
  reducedMotion: boolean,
): void {
  const tool = unit.taskProgress?.tool ?? taskTool(unit);
  const z = camera.zoom;
  if (unit.visor === "sealed-standby" || tool === "standby") {
    ctx.setFill("rgba(100, 116, 139, 0.2)"); ctx.setStroke("rgba(245, 158, 11, 0.65)", 1.6);
    ctx.beginPath(); ctx.arc(ux, uy - 8 * z, 23 * z, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
    return;
  }
  if (tool === "navigate") drawNavigateFx(ctx, unit, state, camera, ux, uy, width, height, timeMs, reducedMotion);
  else if (tool === "extract") drawBeamAndSparks(ctx, ux, uy, z, "rgba(251, 191, 36, 0.9)", "#fde047", timeMs, reducedMotion);
  else if (tool === "scavenge") drawBeamAndSparks(ctx, ux, uy, z, "rgba(56, 189, 248, 0.8)", "#bae6fd", timeMs, reducedMotion);
  else if (tool === "build") drawBuildFx(ctx, ux, uy, z, timeMs, reducedMotion);
  else if (tool === "survey") drawSurveyFx(ctx, ux, uy, z, timeMs, reducedMotion);
  else if (tool === "give" || tool === "cargo") drawGiveFx(ctx, unit, state, camera, ux, uy, width, height, timeMs, reducedMotion);
}
