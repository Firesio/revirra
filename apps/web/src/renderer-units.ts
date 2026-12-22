import type { Canvas2DSink } from "./canvas-port.js";
import { formatTaskShort } from "./display-format.js";
import { drawWarmNightGlow } from "./renderer-fx.js";
import { type CameraState, computeUnitSlotOffset, worldToScreen } from "./renderer-geometry.js";
import { getSprite, unitSpriteKey } from "./sprite-atlas.js";
import type { SectorBootstrap, UnitView, VisorState } from "./types.js";
import { getInterpolatedUnitWorldPos } from "./unit-motion.js";

function visorColor(visor: VisorState): string {
  if (visor === "alert") return "#ef4444";
  if (visor === "low-power") return "#f59e0b";
  if (visor === "sealed-standby") return "#64748b";
  if (visor === "blackout") return "#1e293b";
  if (visor === "analyzing") return "#a78bfa";
  return "#2dd4bf";
}

function drawMechBody(ctx: Canvas2DSink, unit: UnitView, x: number, y: number, z: number, selected: boolean, isNight: boolean, timeMs: number, reducedMotion: boolean): void {
  if (isNight) drawWarmNightGlow(ctx, x, y - 8 * z, 32 * z, "rgba(45, 212, 191, 0.22)");
  if (selected) {
    ctx.setStroke("#fde047", 2.4);
    ctx.beginPath(); ctx.ellipse(x, y + 3 * z, 22 * z, 11 * z, 0, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.setFill("rgba(2, 4, 8, 0.56)");
  ctx.beginPath(); ctx.ellipse(x, y + 4 * z, 16 * z, 7.5 * z, 0, 0, Math.PI * 2); ctx.fill();
  const sprite = getSprite(unitSpriteKey(unit.loadout));
  if (sprite && ctx.drawCanvasImage) {
    const sz = 46 * z;
    ctx.drawCanvasImage(sprite, x - sz / 2, y - sz * 0.78, sz, sz);
    if (unit.activeTask !== "idle" && !reducedMotion && Math.floor(timeMs / 130) % 2 === 0) {
      ctx.setFill(unit.loadout === "BUILDER" ? "#7dd3fc" : "#fde047");
      ctx.beginPath(); ctx.arc(x + 11 * z, y - 14 * z, 2.8 * z, 0, Math.PI * 2); ctx.fill();
    }
  } else {
    ctx.setFill(unit.accentColor);
    ctx.beginPath(); ctx.roundRect(x - 10 * z, y - 15 * z, 20 * z, 14 * z, 4 * z); ctx.fill();
    ctx.setStroke("#020617", 1.5); ctx.stroke();
    ctx.setFill(visorColor(unit.visor)); ctx.fillRect(x - 6 * z, y - 11.5 * z, 12 * z, 4 * z);
  }
  if (unit.taskProgress && unit.taskProgress.totalMin > 0) {
    const pct = Math.max(0.05, Math.min(1, 1 - unit.taskProgress.remainingMin / unit.taskProgress.totalMin));
    ctx.setStroke("#2dd4bf", 2.6);
    ctx.beginPath(); ctx.arc(x, y - 10 * z, 21 * z, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2); ctx.stroke();
  }
}

function fitText(ctx: Canvas2DSink, text: string, maxW: number): string {
  if (ctx.measureTextWidth(text) <= maxW) return text;
  let out = text;
  while (out.length > 1 && ctx.measureTextWidth(`${out}…`) > maxW) out = out.slice(0, -1);
  return `${out}…`;
}

function drawBubble(ctx: Canvas2DSink, x: number, y: number, width: number, text: string, kind: "radio" | "thought"): void {
  ctx.setFont("11px ui-sans-serif, system-ui, sans-serif");
  const display = fitText(ctx, `${kind === "radio" ? "💬 " : "💭 "}${text}`, 220);
  const w = Math.min(246, ctx.measureTextWidth(display) + 18);
  const h = 23;
  const bx = Math.max(10, Math.min(width - w - 10, x - w / 2));
  const by = Math.max(76, y - h);
  ctx.setFill(kind === "radio" ? "rgba(241, 245, 249, 0.96)" : "rgba(38, 22, 60, 0.95)");
  ctx.setStroke(kind === "radio" ? "#2dd4bf" : "#a78bfa", 1.2);
  ctx.beginPath(); ctx.roundRect(bx, by, w, h, kind === "thought" ? 11 : 6); ctx.fill(); ctx.stroke();
  ctx.setFill(kind === "radio" ? "#0f172a" : "#ede9fe");
  ctx.fillText(display, bx + 9, by + 15);
}

function drawBadgeAndBattery(ctx: Canvas2DSink, unit: UnitView, x: number, y: number, z: number, labelDrop = 0): void {
  const ratio = Math.max(0, Math.min(1, unit.batteryKwh / Math.max(1, unit.batteryMaxKwh)));
  const bw = 26 * z; const bx = x - bw / 2;
  ctx.setFill("rgba(2, 4, 8, 0.88)"); ctx.fillRect(bx, y + 5 * z, bw, 3.2 * z);
  ctx.setFill(ratio > 0.35 ? "#2dd4bf" : ratio > 0.18 ? "#f59e0b" : "#ef4444");
  ctx.fillRect(bx, y + 5 * z, bw * ratio, 3.2 * z);
  ctx.setFont("bold 9.5px ui-monospace, SFMono-Regular, monospace");
  const tw = ctx.measureTextWidth(unit.callsign);
  const ly = y + 10 * z + labelDrop;
  ctx.setFill("rgba(7, 10, 15, 0.9)");
  ctx.beginPath(); ctx.roundRect(x - tw / 2 - 4, ly, tw + 8, 13, 3); ctx.fill();
  ctx.setStroke(unit.accentColor, 0.7); ctx.stroke();
  ctx.setFill("#f8fafc"); ctx.fillText(unit.callsign, x - tw / 2, ly + 9.5);
  if (unit.activeTask !== "idle") {
    const label = formatTaskShort(unit.activeTask);
    ctx.setFont("bold 9px ui-sans-serif, system-ui, sans-serif");
    const aw = ctx.measureTextWidth(label);
    ctx.setFill("rgba(45, 212, 191, 0.94)");
    ctx.beginPath(); ctx.roundRect(x - aw / 2 - 6, y - 38 * z, aw + 12, 15, 3); ctx.fill();
    ctx.setFill("#042f2e"); ctx.fillText(label, x - aw / 2, y - 38 * z + 10.5);
  }
}

function peerLabelDrop(unit: UnitView, allUnits: readonly UnitView[]): number {
  const peers = allUnits.filter((u) => u.h3Index === unit.h3Index).sort((a, b) => a.unitId.localeCompare(b.unitId));
  if (peers.length <= 1) return 0;
  return peers.findIndex((u) => u.unitId === unit.unitId) % 2 === 1 ? 15 : 0;
}

export function drawUnitsLayer(
  ctx: Canvas2DSink,
  state: SectorBootstrap,
  camera: CameraState,
  width: number,
  height: number,
  selectedUnitId: string | null,
  showBubbles: boolean,
  timeMs: number,
  reducedMotion: boolean,
): void {
  const isNight = state.dayPhase < 0.25 || state.dayPhase > 0.82;
  const ordered = [...state.units].sort((a, b) => (a.unitId === selectedUnitId ? 1 : b.unitId === selectedUnitId ? -1 : 0));
  for (const unit of ordered) {
    const wPos = getInterpolatedUnitWorldPos(unit, timeMs, reducedMotion);
    const s = worldToScreen(wPos.x, wPos.y, camera, width, height);
    const off = computeUnitSlotOffset(unit, state.units, camera.zoom);
    const ux = s.x + off.x;
    const uy = s.y - 16 * camera.zoom + off.y;
    const bob = reducedMotion || unit.activeTask === "idle" ? 0 : Math.sin(timeMs / 240 + unit.q) * 1.4 * camera.zoom;
    drawMechBody(ctx, unit, ux, uy + bob, camera.zoom, unit.unitId === selectedUnitId, isNight, timeMs, reducedMotion);
    drawBadgeAndBattery(ctx, unit, ux, uy, camera.zoom, peerLabelDrop(unit, state.units));
    const showFull = showBubbles && unit.unitId === selectedUnitId;
    if (showFull && unit.latestThought) drawBubble(ctx, ux, uy - 52 * camera.zoom, width, unit.latestThought, "thought");
    if (showFull && unit.latestRadio) drawBubble(ctx, ux, uy - 79 * camera.zoom, width, unit.latestRadio, "radio");
    if (!showFull && showBubbles && (unit.latestRadio || unit.latestThought)) {
      ctx.setFill(unit.latestRadio ? "#2dd4bf" : "#a78bfa");
      ctx.beginPath(); ctx.arc(ux + 15 * camera.zoom, uy - 28 * camera.zoom, 3.2, 0, Math.PI * 2); ctx.fill();
    }
  }
}
