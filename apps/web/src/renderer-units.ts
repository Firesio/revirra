import type { Canvas2DSink } from "./canvas-port.js";
import { formatTaskShort } from "./display-format.js";
import { computeActiveUnitWorldPos, drawUnitActionFx } from "./renderer-action-fx.js";
import { drawWarmNightGlow } from "./renderer-fx.js";
import { type CameraState, computeUnitSlotOffset, worldToScreen } from "./renderer-geometry.js";
import type { FloatingLabelItem } from "./renderer-labels.js";
import { getSprite, unitSpriteKey } from "./sprite-atlas.js";
import type { SectorBootstrap, UnitView, VisorState } from "./types.js";
import { drawOverheadStatusEmblem, resolveUnitStatusEmblem, type UnitStatusEmblem } from "./unit-status-badge.js";
import { drawUnitVariantLayers, resolveUnitVisualState } from "./unit-visual-variants.js";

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

function drawMechBody(ctx: Canvas2DSink, unit: UnitView, cell: SectorBootstrap["cells"][number] | undefined, dayPhase: number, x: number, y: number, z: number, sz: number, selected: boolean, hovered: boolean, isNight: boolean, timeMs: number, reducedMotion: boolean): void {
  const drawSz = hovered ? sz * 1.1 : sz;
  const dy = hovered ? y - 3 * z : y;
  const vs = resolveUnitVisualState(unit, cell, dayPhase);
  if (isNight || hovered) drawWarmNightGlow(ctx, x, dy - 6 * z, drawSz * 0.72, hovered ? "rgba(94, 234, 212, 0.3)" : "rgba(45, 212, 191, 0.18)");
  if (selected) {
    ctx.setStroke("#fde047", 2.4);
    ctx.beginPath(); ctx.ellipse(x, y + 3 * z, sz * 0.42, sz * 0.2, 0, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.setFill("rgba(2, 4, 8, 0.56)");
  ctx.beginPath(); ctx.ellipse(x, y + 4 * z, sz * 0.34, sz * 0.16, 0, 0, Math.PI * 2); ctx.fill();
  const sprite = getSprite(unitSpriteKey(unit.loadout));
  if (sprite && ctx.drawCanvasImage) {
    ctx.save?.();
    if (vs.powerTier === "blackout") ctx.setAlpha?.(0.62);
    ctx.drawCanvasImage(sprite, x - drawSz / 2, dy - drawSz * 0.78, drawSz, drawSz);
    ctx.restore?.();
    drawUnitVariantLayers(ctx, vs, x, dy, z, drawSz, timeMs, reducedMotion);
    if (hovered) drawTargetingBrackets(ctx, x, dy, drawSz, unit.belief?.status === "AWAKENED" ? "#f87171" : "#5eead4");
    if (unit.activeTask !== "idle" && !reducedMotion && Math.floor(timeMs / 130) % 2 === 0) {
      ctx.setFill(unit.loadout === "BUILDER" ? "#7dd3fc" : "#fde047");
      ctx.beginPath(); ctx.arc(x + drawSz * 0.2, dy - drawSz * 0.28, 2.8 * z, 0, Math.PI * 2); ctx.fill();
    }
    return;
  }
  ctx.setFill(unit.accentColor);
  ctx.beginPath(); ctx.roundRect(x - 10 * z, dy - 15 * z, 20 * z, 14 * z, 4 * z); ctx.fill();
  ctx.setFill(visorColor(unit.visor)); ctx.fillRect(x - 6 * z, dy - 11.5 * z, 12 * z, 4 * z);
  drawUnitVariantLayers(ctx, vs, x, dy, z, drawSz, timeMs, reducedMotion);
  if (hovered) drawTargetingBrackets(ctx, x, dy, drawSz, "#5eead4");
}

function queueUnitLabels(unit: UnitView, emblem: UnitStatusEmblem | null, x: number, y: number, z: number, sz: number, selected: boolean, labels: FloatingLabelItem[]): void {
  const awakened = unit.belief?.status === "AWAKENED";
  if (selected || awakened) {
    labels.push({
      x, y: y + 13 * z, text: unit.callsign, accent: awakened ? "#f87171" : unit.accentColor,
      bg: "rgba(7, 10, 15, 0.94)", textColor: "#f8fafc", priority: selected ? 100 : 88, fontSize: 9.5,
    });
  }
  const topY = y - sz * 0.78 - 17;
  if (emblem?.alertBanner) {
    labels.push({ x, y: topY, text: emblem.alertBanner, accent: emblem.border, bg: emblem.bg, textColor: emblem.textColor, priority: 105, fontSize: 9.5 });
    return;
  }
  if (unit.activeTask === "idle") return;
  const tp = unit.taskProgress;
  const pct = tp && tp.totalMin > 0 ? Math.max(0.03, Math.min(0.99, 1 - tp.remainingMin / tp.totalMin)) : undefined;
  const base = tp?.detail ?? formatTaskShort(unit.activeTask);
  const label = pct !== undefined ? `${base} · ${String(Math.round(pct * 100))}%` : base;
  labels.push({
    x, y: topY, text: label, accent: "#2dd4bf", bg: "rgba(4, 28, 30, 0.94)",
    textColor: "#ccfbf1", priority: selected ? 96 : 75, ...(pct !== undefined ? { progressPct: pct } : {}), fontSize: 9.2,
  });
}

export function drawUnitsLayer(
  ctx: Canvas2DSink, state: SectorBootstrap, camera: CameraState, width: number, height: number,
  selectedUnitId: string | null, _showBubbles: boolean, timeMs: number, reducedMotion: boolean, labels?: FloatingLabelItem[], hoveredUnitId?: string | null,
): void {
  const isNight = state.dayPhase < 0.25 || state.dayPhase > 0.82;
  const z = camera.zoom;
  const sz = Math.max(38, Math.min(68, 48 * z));
  const badgeR = Math.max(8.5, Math.min(11.5, 9.5 * z));
  const ordered = [...state.units].sort((a, b) => (a.unitId === hoveredUnitId || a.unitId === selectedUnitId ? 1 : b.unitId === hoveredUnitId || b.unitId === selectedUnitId ? -1 : 0));
  for (const unit of ordered) {
    const wPos = computeActiveUnitWorldPos(unit, state, timeMs, reducedMotion);
    const s = worldToScreen(wPos.x, wPos.y, camera, width, height);
    const off = computeUnitSlotOffset(unit, state.units, z);
    const ux = s.x + off.x; const uy = s.y - 10 * z + off.y;
    const bob = reducedMotion || unit.activeTask === "idle" ? 0 : Math.sin(timeMs / 240 + unit.q) * 1.4 * z;
    const isSel = unit.unitId === selectedUnitId;
    const isHov = unit.unitId === hoveredUnitId;
    const emblem = resolveUnitStatusEmblem(unit);
    drawUnitActionFx(ctx, unit, state, camera, ux, uy, width, height, timeMs, reducedMotion);
    drawMechBody(ctx, unit, state.cells.find((c) => c.h3Index === unit.h3Index), state.dayPhase, ux, uy + bob, z, sz, isSel, isHov, isNight, timeMs, reducedMotion);
    const ratio = Math.max(0, Math.min(1, unit.batteryKwh / Math.max(1, unit.batteryMaxKwh)));
    const bw = Math.max(22, sz * 0.56);
    ctx.setFill("rgba(2, 4, 8, 0.9)"); ctx.fillRect(ux - bw / 2, uy + 4.5 * z, bw, 3);
    ctx.setFill(ratio > 0.35 ? "#2dd4bf" : ratio > 0.18 ? "#f59e0b" : "#ef4444"); ctx.fillRect(ux - bw / 2, uy + 4.5 * z, bw * ratio, 3);
    if (labels) queueUnitLabels(unit, emblem, ux, uy, z, sz, isSel || isHov, labels);
    if (emblem) drawOverheadStatusEmblem(ctx, emblem, ux, uy - sz * 0.78 + bob * 0.4, badgeR, timeMs, reducedMotion);
  }
}
