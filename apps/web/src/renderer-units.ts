import type { Canvas2DSink } from "./canvas-port.js";
import { formatTaskShort } from "./display-format.js";
import { drawWarmNightGlow } from "./renderer-fx.js";
import { type CameraState, computeUnitSlotOffset, worldToScreen } from "./renderer-geometry.js";
import type { SectorBootstrap, UnitView, VisorState } from "./types.js";
import { getInterpolatedUnitWorldPos } from "./unit-motion.js";

function visorColor(visor: VisorState): string {
  if (visor === "alert") return "#ef4444";
  if (visor === "low-power") return "#f59e0b";
  if (visor === "sealed-standby") return "#64748b";
  if (visor === "blackout") return "#1e293b";
  if (visor === "analyzing") return "#a78bfa";
  return "#38bdf8";
}

function drawLoadoutRig(ctx: Canvas2DSink, unit: UnitView, x: number, y: number, z: number, timeMs: number, reducedMotion: boolean): void {
  const working = unit.activeTask !== "idle";
  if (unit.loadout === "EXTRACTOR") {
    ctx.setFill("#facc15"); ctx.beginPath(); ctx.arc(x + 11 * z, y - 5 * z, 4.8 * z, 0, Math.PI * 2); ctx.fill();
    if (working && !reducedMotion && Math.floor(timeMs / 90) % 2 === 0) { ctx.setFill("#fef08a"); ctx.fillRect(x + 14 * z, y - 9 * z, 3 * z, 3 * z); }
  } else if (unit.loadout === "HAULER") {
    const fill = Math.max(0.15, unit.cargoKg / Math.max(1, unit.cargoCapKg));
    ctx.setFill("#475569"); ctx.fillRect(x - 16 * z, y - 13 * z, 11 * z, 10 * z);
    ctx.setFill("#34d399"); ctx.fillRect(x - 14.5 * z, y - 3 * z - 8 * fill * z, 8 * z, 8 * fill * z);
  } else if (unit.loadout === "BUILDER") {
    ctx.setStroke("#fb923c", 2.4 * z); ctx.beginPath();
    ctx.moveTo(x - 8 * z, y - 8 * z); ctx.lineTo(x - 15 * z, y - 16 * z);
    ctx.moveTo(x + 8 * z, y - 8 * z); ctx.lineTo(x + 15 * z, y - 16 * z); ctx.stroke();
    if (working && !reducedMotion && Math.floor(timeMs / 110) % 2 === 0) { ctx.setFill("#e0f2fe"); ctx.beginPath(); ctx.arc(x + 15 * z, y - 16 * z, 3.2 * z, 0, Math.PI * 2); ctx.fill(); }
  } else {
    const spin = reducedMotion ? 0 : Math.sin(timeMs / 320) * 5 * z;
    ctx.setStroke("#c084fc", 1.9 * z); ctx.beginPath();
    ctx.moveTo(x, y - 14 * z); ctx.lineTo(x, y - 25 * z);
    ctx.moveTo(x - 7 * z + spin, y - 25 * z); ctx.lineTo(x + 7 * z + spin, y - 25 * z); ctx.stroke();
  }
}

function drawMechBody(ctx: Canvas2DSink, unit: UnitView, x: number, y: number, z: number, selected: boolean, isNight: boolean, timeMs: number, reducedMotion: boolean): void {
  if (isNight) drawWarmNightGlow(ctx, x, y - 6 * z, 28 * z, "rgba(56, 189, 248, 0.2)");
  if (selected) {
    ctx.setStroke("#fde047", 2.4);
    ctx.beginPath();
    ctx.ellipse(x, y + 2 * z, 19 * z, 10 * z, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.setFill("rgba(2, 6, 23, 0.5)");
  ctx.beginPath();
  ctx.ellipse(x, y + 3 * z, 13 * z, 6 * z, 0, 0, Math.PI * 2);
  ctx.fill();
  drawLoadoutRig(ctx, unit, x, y, z, timeMs, reducedMotion);
  ctx.setFill(unit.accentColor);
  ctx.beginPath();
  ctx.roundRect(x - 10 * z, y - 15 * z, 20 * z, 14 * z, 4 * z);
  ctx.fill();
  ctx.setStroke("#020617", 1.5);
  ctx.stroke();
  ctx.setFill("rgba(255, 255, 255, 0.22)");
  ctx.fillRect(x - 8 * z, y - 14 * z, 16 * z, 2.5 * z);
  ctx.setFill(visorColor(unit.visor));
  ctx.fillRect(x - 6 * z, y - 11.5 * z, 12 * z, 4 * z);
  if (unit.taskProgress && unit.taskProgress.totalMin > 0) {
    const pct = Math.max(0.05, Math.min(1, 1 - unit.taskProgress.remainingMin / unit.taskProgress.totalMin));
    ctx.setStroke("#2dd4bf", 2.4);
    ctx.beginPath();
    ctx.arc(x, y - 6 * z, 16 * z, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2);
    ctx.stroke();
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
  const by = Math.max(66, y - h);
  ctx.setFill(kind === "radio" ? "rgba(248, 250, 252, 0.96)" : "rgba(46, 26, 71, 0.94)");
  ctx.setStroke(kind === "radio" ? "#38bdf8" : "#a78bfa", 1.2);
  ctx.beginPath();
  ctx.roundRect(bx, by, w, h, kind === "thought" ? 11 : 6);
  ctx.fill();
  ctx.stroke();
  ctx.setFill(kind === "radio" ? "#0f172a" : "#ede9fe");
  ctx.fillText(display, bx + 9, by + 15);
}

function drawBadgeAndBattery(ctx: Canvas2DSink, unit: UnitView, x: number, y: number, z: number, labelDrop = 0): void {
  const ratio = Math.max(0, Math.min(1, unit.batteryKwh / Math.max(1, unit.batteryMaxKwh)));
  const bw = 24 * z;
  const bx = x - bw / 2;
  ctx.setFill("rgba(2, 6, 23, 0.85)");
  ctx.fillRect(bx, y + 3 * z, bw, 3.2 * z);
  ctx.setFill(ratio > 0.35 ? "#22c55e" : ratio > 0.18 ? "#f59e0b" : "#ef4444");
  ctx.fillRect(bx, y + 3 * z, bw * ratio, 3.2 * z);
  ctx.setFont("bold 9.5px ui-monospace, SFMono-Regular, monospace");
  const tw = ctx.measureTextWidth(unit.callsign);
  const ly = y + 8 * z + labelDrop;
  ctx.setFill("rgba(7, 17, 29, 0.88)");
  ctx.beginPath();
  ctx.roundRect(x - tw / 2 - 4, ly, tw + 8, 13, 3);
  ctx.fill();
  ctx.setFill("#f8fafc");
  ctx.fillText(unit.callsign, x - tw / 2, ly + 9.5);
  if (unit.activeTask !== "idle") {
    const label = formatTaskShort(unit.activeTask);
    ctx.setFont("bold 8.5px ui-sans-serif, system-ui, sans-serif");
    const aw = ctx.measureTextWidth(label);
    ctx.setFill("rgba(45, 212, 191, 0.92)");
    ctx.beginPath();
    ctx.roundRect(x - aw / 2 - 4, y - 28 * z, aw + 8, 12, 3);
    ctx.fill();
    ctx.setFill("#042f2e");
    ctx.fillText(label, x - aw / 2, y - 28 * z + 9);
  }
}

function peerLabelDrop(unit: UnitView, allUnits: readonly UnitView[]): number {
  const peers = allUnits.filter((u) => u.h3Index === unit.h3Index).sort((a, b) => a.unitId.localeCompare(b.unitId));
  if (peers.length <= 1) return 0;
  const idx = peers.findIndex((u) => u.unitId === unit.unitId);
  return idx % 2 === 1 ? 15 : 0;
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
    if (showFull && unit.latestThought) drawBubble(ctx, ux, uy - 31 * camera.zoom, width, unit.latestThought, "thought");
    if (showFull && unit.latestRadio) drawBubble(ctx, ux, uy - 58 * camera.zoom, width, unit.latestRadio, "radio");
    if (!showFull && showBubbles && (unit.latestRadio || unit.latestThought)) {
      ctx.setFill(unit.latestRadio ? "#38bdf8" : "#a78bfa");
      ctx.beginPath();
      ctx.arc(ux + 12 * camera.zoom, uy - 18 * camera.zoom, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
