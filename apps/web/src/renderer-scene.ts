import type { Canvas2DSink } from "./canvas-port.js";
import {
  type CameraState,
  computeUnitSlotOffset,
  cullVisibleHexes,
  getUnitScreenPoint,
} from "./renderer-geometry.js";
import { drawHexPrism } from "./renderer-hex.js";
import type { SectorBootstrap, UnitView, VisorState, WreckView } from "./types.js";

function visorColor(visor: VisorState): string {
  if (visor === "alert") return "#ef4444";
  if (visor === "low-power") return "#f59e0b";
  if (visor === "sealed-standby") return "#64748b";
  if (visor === "blackout") return "#1e293b";
  if (visor === "analyzing") return "#a78bfa";
  return "#38bdf8";
}

function drawLoadoutSilhouette(
  ctx: Canvas2DSink,
  unit: UnitView,
  x: number,
  y: number,
  z: number,
  timeMs: number,
  reducedMotion: boolean,
): void {
  if (unit.loadout === "EXTRACTOR") {
    ctx.setFill("#facc15");
    ctx.beginPath();
    ctx.arc(x + 11 * z, y - 4 * z, 5 * z, 0, Math.PI * 2);
    ctx.fill();
  } else if (unit.loadout === "HAULER") {
    ctx.setFill("#94a3b8");
    ctx.fillRect(x - 15 * z, y - 13 * z, 11 * z, 10 * z);
  } else if (unit.loadout === "BUILDER") {
    ctx.setStroke("#fb923c", 2.2 * z);
    ctx.beginPath();
    ctx.moveTo(x - 8 * z, y - 8 * z);
    ctx.lineTo(x - 14 * z, y - 15 * z);
    ctx.moveTo(x + 8 * z, y - 8 * z);
    ctx.lineTo(x + 14 * z, y - 15 * z);
    ctx.stroke();
  } else {
    const spin = reducedMotion ? 0 : Math.sin(timeMs / 350) * 5 * z;
    ctx.setStroke("#c084fc", 1.8 * z);
    ctx.beginPath();
    ctx.moveTo(x, y - 14 * z);
    ctx.lineTo(x, y - 24 * z);
    ctx.moveTo(x - 6 * z + spin, y - 24 * z);
    ctx.lineTo(x + 6 * z + spin, y - 24 * z);
    ctx.stroke();
  }
}

function drawUnitChassis(
  ctx: Canvas2DSink,
  unit: UnitView,
  x: number,
  y: number,
  z: number,
  selected: boolean,
  timeMs: number,
  reducedMotion: boolean,
): void {
  if (selected) {
    ctx.setStroke("#fde047", 2.5);
    ctx.beginPath();
    ctx.ellipse(x, y + 2 * z, 18 * z, 10 * z, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.setFill("rgba(15, 23, 42, 0.45)");
  ctx.beginPath();
  ctx.ellipse(x, y + 3 * z, 13 * z, 6 * z, 0, 0, Math.PI * 2);
  ctx.fill();
  drawLoadoutSilhouette(ctx, unit, x, y, z, timeMs, reducedMotion);
  ctx.setFill(unit.accentColor);
  ctx.beginPath();
  ctx.roundRect(x - 10 * z, y - 15 * z, 20 * z, 14 * z, 4 * z);
  ctx.fill();
  ctx.setStroke("#0f172a", 1.4);
  ctx.stroke();
  ctx.setFill(visorColor(unit.visor));
  ctx.fillRect(x - 6 * z, y - 12 * z, 12 * z, 4 * z);
  if (unit.auxRetrofits.some((r) => r !== null)) {
    ctx.setFill("#e2e8f0");
    ctx.fillRect(x - 12 * z, y - 10 * z, 3 * z, 6 * z);
  }
}

function fitTextToWidth(ctx: Canvas2DSink, text: string, maxWidth: number): string {
  if (ctx.measureTextWidth(text) <= maxWidth) {
    return text;
  }
  let out = text;
  while (out.length > 1 && ctx.measureTextWidth(`${out}…`) > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

function drawBubble(ctx: Canvas2DSink, x: number, y: number, text: string, kind: "radio" | "thought"): void {
  ctx.setFont("11px ui-sans-serif, system-ui, sans-serif");
  const prefix = kind === "radio" ? "💬 " : "💭 ";
  const display = fitTextToWidth(ctx, `${prefix}${text}`, 222);
  const w = Math.min(244, ctx.measureTextWidth(display) + 18);
  const h = 23;
  const bx = x - w / 2;
  const by = y - h;
  ctx.setFill(kind === "radio" ? "rgba(248, 250, 252, 0.96)" : "rgba(46, 26, 71, 0.94)");
  ctx.setStroke(kind === "radio" ? "#38bdf8" : "#a78bfa", 1.2);
  ctx.beginPath();
  ctx.roundRect(bx, by, w, h, kind === "thought" ? 11 : 6);
  ctx.fill();
  ctx.stroke();
  ctx.setFill(kind === "radio" ? "#0f172a" : "#ede9fe");
  ctx.fillText(display, bx + 9, by + 15);
}

function drawBatteryAndLabel(ctx: Canvas2DSink, unit: UnitView, x: number, y: number, z: number): void {
  const ratio = Math.max(0, Math.min(1, unit.batteryKwh / Math.max(1, unit.batteryMaxKwh)));
  const bw = 24 * z;
  const bx = x - bw / 2;
  const by = y + 3 * z;
  ctx.setFill("rgba(15, 23, 42, 0.85)");
  ctx.fillRect(bx, by, bw, 3.2 * z);
  ctx.setFill(ratio > 0.35 ? "#22c55e" : ratio > 0.18 ? "#f59e0b" : "#ef4444");
  ctx.fillRect(bx, by, bw * ratio, 3.2 * z);
  ctx.setFont("bold 9.5px ui-monospace, SFMono-Regular, monospace");
  const tw = ctx.measureTextWidth(unit.callsign);
  ctx.setFill("rgba(15, 23, 42, 0.78)");
  ctx.beginPath();
  ctx.roundRect(x - tw / 2 - 4, by + 5 * z, tw + 8, 13, 3);
  ctx.fill();
  ctx.setFill("#f8fafc");
  ctx.fillText(unit.callsign, x - tw / 2, by + 5 * z + 10);
  if (unit.activeTask !== "idle") {
    const taskTxt = unit.activeTask.split(" ")[0] ?? unit.activeTask;
    ctx.setFont("9px ui-monospace, SFMono-Regular, monospace");
    const aw = ctx.measureTextWidth(taskTxt);
    ctx.setFill("rgba(167, 139, 250, 0.92)");
    ctx.beginPath();
    ctx.roundRect(x - aw / 2 - 3, y - 27 * z, aw + 6, 11, 3);
    ctx.fill();
    ctx.setFill("#0f172a");
    ctx.fillText(taskTxt, x - aw / 2, y - 27 * z + 8.5);
  }
}

function drawWreckHusk(
  ctx: Canvas2DSink,
  wreck: WreckView,
  camera: CameraState,
  width: number,
  height: number,
  timeMs: number,
  reducedMotion: boolean,
): void {
  const pt = getUnitScreenPoint(wreck, camera, width, height);
  const z = camera.zoom;
  const x = pt.x;
  const y = pt.y - 12 * z;
  ctx.setFill("#475569");
  ctx.fillRect(x - 10 * z, y - 8 * z, 20 * z, 8 * z);
  ctx.setStroke("#f97316", 1.5);
  ctx.strokeRect(x - 10 * z, y - 8 * z, 20 * z, 8 * z);
  const rise = reducedMotion ? 0 : ((timeMs / 800) % 1) * 10 * z;
  ctx.setFill("rgba(100, 116, 139, 0.55)");
  ctx.beginPath();
  ctx.arc(x, y - 14 * z - rise, 6 * z, 0, Math.PI * 2);
  ctx.fill();
}

function drawWeatherOverlay(
  ctx: Canvas2DSink,
  state: SectorBootstrap,
  width: number,
  height: number,
  timeMs: number,
  reducedMotion: boolean,
): void {
  if (state.dayPhase < 0.25 || state.dayPhase > 0.82) {
    ctx.setFill("rgba(15, 23, 42, 0.28)");
    ctx.fillRect(0, 0, width, height);
  }
  if (state.weather === "acid_dust_front") {
    ctx.setFill("rgba(180, 83, 9, 0.16)");
    ctx.fillRect(0, 0, width, height);
    if (!reducedMotion) {
      ctx.setStroke("rgba(251, 191, 36, 0.22)", 1.2);
      const offset = (timeMs * 0.14) % 90;
      for (let i = -1; i < 16; i += 1) {
        const y = ((i * 58 + offset) % (height + 80)) - 20;
        ctx.beginPath();
        ctx.moveTo(width, y);
        ctx.lineTo(0, y + 18);
        ctx.stroke();
      }
    }
  } else if (state.weather === "acid_monsoon") {
    ctx.setFill("rgba(30, 58, 138, 0.18)");
    ctx.fillRect(0, 0, width, height);
  }
}

export interface RenderDioramaOptions {
  readonly selectedUnitId: string | null;
  readonly showBubbles: boolean;
  readonly reducedMotion: boolean;
  readonly timeMs: number;
  readonly orbitalPingH3?: string | null;
}

function drawUnitsLayer(
  ctx: Canvas2DSink,
  state: SectorBootstrap,
  camera: CameraState,
  width: number,
  height: number,
  opts: RenderDioramaOptions,
): void {
  const bubbleUnitId = opts.selectedUnitId ?? state.units.find((u) => u.latestRadio !== undefined)?.unitId ?? null;
  const ordered = [...state.units].sort((a, b) => (a.unitId === opts.selectedUnitId ? 1 : b.unitId === opts.selectedUnitId ? -1 : 0));
  for (const unit of ordered) {
    const base = getUnitScreenPoint(unit, camera, width, height);
    const off = computeUnitSlotOffset(unit, state.units, camera.zoom);
    const ux = base.x + off.x;
    const uy = base.y - 16 * camera.zoom + off.y;
    drawUnitChassis(ctx, unit, ux, uy, camera.zoom, unit.unitId === opts.selectedUnitId, opts.timeMs, opts.reducedMotion);
    drawBatteryAndLabel(ctx, unit, ux, uy, camera.zoom);
    const showFull = opts.showBubbles && unit.unitId === bubbleUnitId;
    if (showFull && unit.latestThought !== undefined) {
      drawBubble(ctx, ux, uy - 29 * camera.zoom, unit.latestThought, "thought");
    }
    if (showFull && unit.latestRadio !== undefined) {
      drawBubble(ctx, ux, uy - 57 * camera.zoom, unit.latestRadio, "radio");
    } else if (!showFull && opts.showBubbles && (unit.latestRadio !== undefined || unit.latestThought !== undefined)) {
      ctx.setFill(unit.latestRadio !== undefined ? "#38bdf8" : "#a78bfa");
      ctx.beginPath();
      ctx.arc(ux + 11 * camera.zoom, uy - 17 * camera.zoom, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawOrbitalPingReticle(
  ctx: Canvas2DSink,
  cx: number,
  cy: number,
  zoom: number,
  timeMs: number,
  reducedMotion: boolean,
): void {
  const pulse = reducedMotion ? 18 : 14 + ((timeMs / 45) % 14);
  ctx.setStroke("#f59e0b", 2.6);
  ctx.beginPath();
  ctx.arc(cx, cy - 12 * zoom, pulse * zoom, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setStroke("#fde68a", 1.6);
  ctx.beginPath();
  ctx.moveTo(cx - 10 * zoom, cy - 12 * zoom);
  ctx.lineTo(cx + 10 * zoom, cy - 12 * zoom);
  ctx.moveTo(cx, cy - 22 * zoom);
  ctx.lineTo(cx, cy - 2 * zoom);
  ctx.stroke();
}

export function renderDioramaFrame(
  ctx: Canvas2DSink,
  state: SectorBootstrap,
  camera: CameraState,
  width: number,
  height: number,
  opts: RenderDioramaOptions,
): number {
  ctx.clearRect(0, 0, width, height);
  ctx.setFill("#0b1320");
  ctx.fillRect(0, 0, width, height);
  const visible = cullVisibleHexes(state.cells, camera, width, height, 150);
  for (const item of visible) {
    drawHexPrism(ctx, item.cell, item.cx, item.cy, camera.zoom, opts.timeMs, opts.reducedMotion);
    if (opts.orbitalPingH3 === item.cell.h3Index) {
      drawOrbitalPingReticle(ctx, item.cx, item.cy, camera.zoom, opts.timeMs, opts.reducedMotion);
    }
  }
  for (const wreck of state.wrecks) {
    drawWreckHusk(ctx, wreck, camera, width, height, opts.timeMs, opts.reducedMotion);
  }
  drawUnitsLayer(ctx, state, camera, width, height, opts);
  drawWeatherOverlay(ctx, state, width, height, opts.timeMs, opts.reducedMotion);
  return visible.length;
}
