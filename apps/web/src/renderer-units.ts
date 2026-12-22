import type { Canvas2DSink } from "./canvas-port.js";
import { formatTaskShort } from "./display-format.js";
import { drawWarmNightGlow } from "./renderer-fx.js";
import { computeActiveUnitWorldPos, drawUnitActionFx } from "./renderer-action-fx.js";
import { type CameraState, computeUnitSlotOffset, worldToScreen } from "./renderer-geometry.js";
import type { FloatingLabelItem } from "./renderer-labels.js";
import { getSprite, unitSpriteKey } from "./sprite-atlas.js";
import type { SectorBootstrap, UnitView, VisorState } from "./types.js";
import { drawOverheadStatusEmblem, resolveUnitStatusEmblem, type UnitStatusEmblem } from "./unit-status-badge.js";

function visorColor(visor: VisorState): string {
  if (visor === "alert") return "#ef4444";
  if (visor === "low-power") return "#f59e0b";
  if (visor === "sealed-standby") return "#64748b";
  if (visor === "blackout") return "#1e293b";
  if (visor === "analyzing") return "#a78bfa";
  return "#2dd4bf";
}

function mechSpriteSize(z: number): number {
  return Math.max(44, Math.min(82, 58 * z));
}

function drawMechBody(ctx: Canvas2DSink, unit: UnitView, x: number, y: number, z: number, sz: number, selected: boolean, isNight: boolean, timeMs: number, reducedMotion: boolean): void {
  if (isNight) drawWarmNightGlow(ctx, x, y - 8 * z, sz * 0.7, "rgba(45, 212, 191, 0.22)");
  if (selected) {
    ctx.setStroke("#fde047", 2.6);
    ctx.beginPath(); ctx.ellipse(x, y + 3 * z, sz * 0.42, sz * 0.2, 0, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.setFill("rgba(2, 4, 8, 0.58)");
  ctx.beginPath(); ctx.ellipse(x, y + 4 * z, sz * 0.34, sz * 0.16, 0, 0, Math.PI * 2); ctx.fill();
  const sprite = getSprite(unitSpriteKey(unit.loadout));
  if (sprite && ctx.drawCanvasImage) {
    ctx.drawCanvasImage(sprite, x - sz / 2, y - sz * 0.78, sz, sz);
    if (unit.activeTask !== "idle" && !reducedMotion && Math.floor(timeMs / 130) % 2 === 0) {
      ctx.setFill(unit.loadout === "BUILDER" ? "#7dd3fc" : "#fde047");
      ctx.beginPath(); ctx.arc(x + sz * 0.2, y - sz * 0.28, 3 * z, 0, Math.PI * 2); ctx.fill();
    }
    return;
  }
  ctx.setFill(unit.accentColor);
  ctx.beginPath(); ctx.roundRect(x - 10 * z, y - 15 * z, 20 * z, 14 * z, 4 * z); ctx.fill();
  ctx.setStroke("#020617", 1.5); ctx.stroke();
  ctx.setFill(visorColor(unit.visor)); ctx.fillRect(x - 6 * z, y - 11.5 * z, 12 * z, 4 * z);
}

function queueUnitLabels(unit: UnitView, emblem: UnitStatusEmblem, x: number, y: number, z: number, sz: number, selected: boolean, labels: FloatingLabelItem[]): void {
  const awakened = unit.belief?.status === "AWAKENED";
  labels.push({
    x, y: y + 15 * z, text: unit.callsign, accent: awakened ? "#f87171" : unit.accentColor,
    bg: "rgba(7, 10, 15, 0.94)", textColor: "#f8fafc", priority: selected ? 100 : 80, fontSize: 10,
  });
  const topY = y - sz * 0.78 - 18;
  if (emblem.alertBanner) {
    labels.push({
      x, y: topY, text: emblem.alertBanner, accent: emblem.border, bg: emblem.bg,
      textColor: emblem.textColor, priority: 105, fontSize: 9.5,
    });
    return;
  }
  if (unit.activeTask === "idle") return;
  const tp = unit.taskProgress;
  const pct = tp && tp.totalMin > 0 ? Math.max(0.03, Math.min(0.99, 1 - tp.remainingMin / tp.totalMin)) : undefined;
  const base = tp?.detail ?? formatTaskShort(unit.activeTask);
  const label = pct !== undefined ? `${base} · ${String(Math.round(pct * 100))}%` : base;
  labels.push({
    x, y: topY, text: label, accent: "#2dd4bf", bg: "rgba(4, 28, 30, 0.94)",
    textColor: "#ccfbf1", priority: selected ? 95 : 75, ...(pct !== undefined ? { progressPct: pct } : {}), fontSize: 9.5,
  });
}

function drawBatteryAndLabels(ctx: Canvas2DSink, unit: UnitView, emblem: UnitStatusEmblem, x: number, y: number, z: number, sz: number, selected: boolean, labels?: FloatingLabelItem[]): void {
  const ratio = Math.max(0, Math.min(1, unit.batteryKwh / Math.max(1, unit.batteryMaxKwh)));
  const bw = Math.max(24, sz * 0.56); const bx = x - bw / 2;
  ctx.setFill("rgba(2, 4, 8, 0.9)"); ctx.fillRect(bx, y + 4.5 * z, bw, 3.6);
  ctx.setFill(ratio > 0.35 ? "#2dd4bf" : ratio > 0.18 ? "#f59e0b" : "#ef4444");
  ctx.fillRect(bx, y + 4.5 * z, bw * ratio, 3.6);
  if (labels) {
    queueUnitLabels(unit, emblem, x, y, z, sz, selected, labels);
    return;
  }
  ctx.setFont("bold 10px ui-monospace, SFMono-Regular, monospace");
  const tw = ctx.measureTextWidth(unit.callsign);
  ctx.setFill("rgba(7, 10, 15, 0.92)");
  ctx.beginPath(); ctx.roundRect(x - tw / 2 - 4, y + 10 * z, tw + 8, 14, 3); ctx.fill();
  ctx.setFill("#f8fafc"); ctx.fillText(unit.callsign, x - tw / 2, y + 10 * z + 10);
}

export function drawUnitsLayer(
  ctx: Canvas2DSink, state: SectorBootstrap, camera: CameraState, width: number, height: number,
  selectedUnitId: string | null, _showBubbles: boolean, timeMs: number, reducedMotion: boolean, labels?: FloatingLabelItem[],
): void {
  const isNight = state.dayPhase < 0.25 || state.dayPhase > 0.82;
  const sz = mechSpriteSize(camera.zoom);
  const badgeR = Math.max(9.5, Math.min(13, 10.5 * camera.zoom));
  const ordered = [...state.units].sort((a, b) => (a.unitId === selectedUnitId ? 1 : b.unitId === selectedUnitId ? -1 : 0));
  for (const unit of ordered) {
    const wPos = computeActiveUnitWorldPos(unit, state, timeMs, reducedMotion);
    const s = worldToScreen(wPos.x, wPos.y, camera, width, height);
    const off = computeUnitSlotOffset(unit, state.units, camera.zoom);
    const ux = s.x + off.x; const uy = s.y - 14 * camera.zoom + off.y;
    const bob = reducedMotion || unit.activeTask === "idle" ? 0 : Math.sin(timeMs / 240 + unit.q) * 1.4 * camera.zoom;
    const isSel = unit.unitId === selectedUnitId;
    const emblem = resolveUnitStatusEmblem(unit);
    drawUnitActionFx(ctx, unit, state, camera, ux, uy, width, height, timeMs, reducedMotion);
    drawMechBody(ctx, unit, ux, uy + bob, camera.zoom, sz, isSel, isNight, timeMs, reducedMotion);
    drawBatteryAndLabels(ctx, unit, emblem, ux, uy, camera.zoom, sz, isSel, labels);
    drawOverheadStatusEmblem(ctx, emblem, ux, uy - sz * 0.78 + bob * 0.4, badgeR, timeMs, reducedMotion);
  }
}
