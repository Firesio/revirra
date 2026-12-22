import type { Canvas2DSink } from "./canvas-port.js";
import { formatTaskShort } from "./display-format.js";
import { computeActiveUnitWorldPos, drawUnitActionFx } from "./renderer-action-fx.js";
import { drawWarmNightGlow } from "./renderer-fx.js";
import { type CameraState, worldToScreen } from "./renderer-geometry.js";
import type { FloatingLabelItem } from "./renderer-labels.js";
import { getSprite, unitSpriteKey } from "./sprite-atlas.js";
import type { SectorBootstrap, UnitView, VisorState } from "./types.js";
import { drawOverheadStatusEmblem, highestSquadEmblem, pickSquadLead, resolveUnitStatusEmblem, type UnitStatusEmblem } from "./unit-status-badge.js";

function visorColor(visor: VisorState): string {
  if (visor === "alert") return "#ef4444";
  if (visor === "low-power") return "#f59e0b";
  if (visor === "sealed-standby") return "#64748b";
  if (visor === "blackout") return "#1e293b";
  if (visor === "analyzing") return "#a78bfa";
  return "#2dd4bf";
}

function drawMechBody(ctx: Canvas2DSink, unit: UnitView, x: number, y: number, z: number, sz: number, selected: boolean, isNight: boolean, timeMs: number, reducedMotion: boolean, stacked: boolean): void {
  if (isNight) drawWarmNightGlow(ctx, x, y - 8 * z, sz * 0.68, "rgba(45, 212, 191, 0.2)");
  if (stacked) {
    ctx.setStroke("rgba(45, 212, 191, 0.35)", 1.5);
    ctx.beginPath(); ctx.ellipse(x, y + 6 * z, sz * 0.48, sz * 0.23, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.setStroke("rgba(148, 163, 184, 0.3)", 1.1);
    ctx.beginPath(); ctx.ellipse(x, y + 9 * z, sz * 0.56, sz * 0.27, 0, 0, Math.PI * 2); ctx.stroke();
  }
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
  ctx.setFill(visorColor(unit.visor)); ctx.fillRect(x - 6 * z, y - 11.5 * z, 12 * z, 4 * z);
}

function drawSquadDots(ctx: Canvas2DSink, group: readonly UnitView[], x: number, y: number, timeMs: number, reducedMotion: boolean): void {
  const gap = 9;
  const startX = x - ((group.length - 1) * gap) / 2;
  for (let i = 0; i < group.length; i += 1) {
    const u = group[i]; if (!u) continue;
    const isAwake = u.belief?.status === "AWAKENED";
    const r = isAwake && !reducedMotion && Math.floor(timeMs / 250) % 2 === 0 ? 3.8 : 3;
    ctx.setFill(isAwake ? "#ef4444" : u.accentColor);
    ctx.beginPath(); ctx.arc(startX + i * gap, y, r, 0, Math.PI * 2); ctx.fill();
    ctx.setStroke("#020617", 1.1); ctx.stroke();
  }
}

function pushEmblemBanner(unit: UnitView, emblem: UnitStatusEmblem | null, x: number, topY: number, selected: boolean, labels: FloatingLabelItem[]): void {
  if (!emblem) return;
  if (emblem.alertBanner) {
    labels.push({ x, y: topY, text: emblem.alertBanner, accent: emblem.border, bg: emblem.bg, textColor: emblem.textColor, priority: 105, fontSize: 9.5 });
    return;
  }
  if (unit.activeTask === "idle") return;
  const tp = unit.taskProgress;
  const pct = tp && tp.totalMin > 0 ? Math.max(0.03, Math.min(0.99, 1 - tp.remainingMin / tp.totalMin)) : undefined;
  const base = tp?.detail ?? formatTaskShort(unit.activeTask);
  const label = pct !== undefined ? `${base} · ${String(Math.round(pct * 100))}%` : base;
  labels.push({ x, y: topY, text: label, accent: "#2dd4bf", bg: "rgba(4, 28, 30, 0.94)", textColor: "#ccfbf1", priority: selected ? 95 : 75, ...(pct !== undefined ? { progressPct: pct } : {}), fontSize: 9.5 });
}

function drawUnitGroup(
  ctx: Canvas2DSink, group: readonly UnitView[], state: SectorBootstrap, camera: CameraState,
  width: number, height: number, selectedUnitId: string | null, isNight: boolean, timeMs: number, reducedMotion: boolean, labels?: FloatingLabelItem[],
): void {
  const stacked = group.length >= 2;
  const lead = pickSquadLead(group, selectedUnitId);
  const emblem = stacked ? highestSquadEmblem(group) : resolveUnitStatusEmblem(lead);
  const wPos = computeActiveUnitWorldPos(lead, state, timeMs, reducedMotion);
  const s = worldToScreen(wPos.x, wPos.y, camera, width, height);
  const z = camera.zoom;
  const sz = stacked ? Math.max(42, Math.min(70, 50 * z)) : Math.max(44, Math.min(76, 54 * z));
  const ux = s.x; const uy = s.y + (stacked ? 20 : 8) * z;
  const bob = reducedMotion || lead.activeTask === "idle" ? 0 : Math.sin(timeMs / 240 + lead.q) * 1.4 * z;
  const anySel = group.some((u) => u.unitId === selectedUnitId);
  drawUnitActionFx(ctx, lead, state, camera, ux, uy, width, height, timeMs, reducedMotion);
  drawMechBody(ctx, lead, ux, uy + bob, z, sz, anySel, isNight, timeMs, reducedMotion, stacked);
  const ratio = Math.max(0, Math.min(1, lead.batteryKwh / Math.max(1, lead.batteryMaxKwh)));
  const bw = Math.max(24, sz * 0.56);
  ctx.setFill("rgba(2, 4, 8, 0.9)"); ctx.fillRect(ux - bw / 2, uy + 4.5 * z, bw, 3.6);
  ctx.setFill(ratio > 0.35 ? "#2dd4bf" : ratio > 0.18 ? "#f59e0b" : "#ef4444"); ctx.fillRect(ux - bw / 2, uy + 4.5 * z, bw * ratio, 3.6);
  if (stacked) drawSquadDots(ctx, group, ux, uy + 11.5 * z, timeMs, reducedMotion);
  if (labels) {
    const anyAwake = group.some((u) => u.belief?.status === "AWAKENED");
    const pillText = stacked ? `${anyAwake ? "! " : ""}×${String(group.length)} SQUAD` : lead.callsign;
    labels.push({ x: ux, y: uy + (stacked ? 22 : 16) * z, text: pillText, accent: anyAwake ? "#f87171" : stacked ? "#2dd4bf" : lead.accentColor, bg: "rgba(7, 10, 15, 0.94)", textColor: "#f8fafc", priority: stacked ? 98 : anySel ? 100 : 80, fontSize: 10 });
    const bannerOwner = group.find((u) => resolveUnitStatusEmblem(u)?.rank === emblem?.rank) ?? lead;
    pushEmblemBanner(bannerOwner, emblem, ux, uy - sz * 0.78 - 19, anySel, labels);
  }
  if (emblem) drawOverheadStatusEmblem(ctx, emblem, ux, uy - sz * 0.78 + bob * 0.4, Math.max(9.5, Math.min(12.5, 10.5 * z)), timeMs, reducedMotion);
}

export function drawUnitsLayer(
  ctx: Canvas2DSink, state: SectorBootstrap, camera: CameraState, width: number, height: number,
  selectedUnitId: string | null, _showBubbles: boolean, timeMs: number, reducedMotion: boolean, labels?: FloatingLabelItem[],
): void {
  const isNight = state.dayPhase < 0.25 || state.dayPhase > 0.82;
  const groups = new Map<string, UnitView[]>();
  for (const unit of state.units) {
    const list = groups.get(unit.h3Index) ?? [];
    list.push(unit);
    groups.set(unit.h3Index, list);
  }
  for (const group of groups.values()) {
    drawUnitGroup(ctx, group, state, camera, width, height, selectedUnitId, isNight, timeMs, reducedMotion, labels);
  }
}
