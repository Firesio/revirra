import type { Canvas2DSink } from "./canvas-port.js";
import { tierAlphas } from "./camera.js";
import { formatLandmark } from "./display-format.js";
import { renderEarthLayer } from "./renderer-earth.js";
import { drawAtmosphereAndWeather } from "./renderer-fx.js";
import { type CameraState, cullVisibleHexes, getUnitScreenPoint } from "./renderer-geometry.js";
import { drawHexPrism } from "./renderer-hex.js";
import { renderRegionalLayer } from "./renderer-regional.js";
import { drawUnitsLayer } from "./renderer-units.js";
import type { PlanetOverview, SectorBootstrap, WreckView } from "./types.js";

export interface RenderDioramaOptions {
  readonly selectedUnitId: string | null;
  readonly selectedHexH3?: string | null;
  readonly hoveredHexH3?: string | null;
  readonly hoveredSectorId?: string | null;
  readonly planetOverview: PlanetOverview;
  readonly showBubbles: boolean;
  readonly reducedMotion: boolean;
  readonly timeMs: number;
  readonly orbitalPingH3?: string | null;
}

function drawWreckHusk(ctx: Canvas2DSink, wreck: WreckView, camera: CameraState, width: number, height: number, timeMs: number, reducedMotion: boolean): void {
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

function drawOrbitalPingReticle(ctx: Canvas2DSink, cx: number, cy: number, z: number, timeMs: number, reducedMotion: boolean): void {
  const pulse = reducedMotion ? 18 : 14 + ((timeMs / 45) % 14);
  ctx.setStroke("#f59e0b", 2.4);
  ctx.beginPath();
  ctx.arc(cx, cy - 12 * z, pulse * z, 0, Math.PI * 2);
  ctx.stroke();
}

function drawBackdrop(ctx: Canvas2DSink, width: number, height: number): void {
  if (ctx.setLinearGradientFill) {
    ctx.setLinearGradientFill(0, 0, 0, height, [
      { offset: 0, color: "#071422" },
      { offset: 0.55, color: "#0c2235" },
      { offset: 1, color: "#06111c" },
    ]);
  } else {
    ctx.setFill("#091928");
  }
  ctx.fillRect(0, 0, width, height);
}

function drawTacticalTier(ctx: Canvas2DSink, state: SectorBootstrap, camera: CameraState, width: number, height: number, opts: RenderDioramaOptions): number {
  const visible = cullVisibleHexes(state.cells, camera, width, height, 240);
  for (const item of visible) {
    const highlighted = item.cell.h3Index === opts.selectedHexH3 || item.cell.h3Index === opts.hoveredHexH3;
    drawHexPrism(ctx, item.cell, item.cx, item.cy, camera.zoom, opts.timeMs, opts.reducedMotion, highlighted);
    if (opts.orbitalPingH3 === item.cell.h3Index) drawOrbitalPingReticle(ctx, item.cx, item.cy, camera.zoom, opts.timeMs, opts.reducedMotion);
  }
  for (const wreck of state.wrecks) drawWreckHusk(ctx, wreck, camera, width, height, opts.timeMs, opts.reducedMotion);
  drawUnitsLayer(ctx, state, camera, width, height, opts.selectedUnitId, opts.showBubbles, opts.timeMs, opts.reducedMotion);
  const hc = opts.hoveredHexH3 ? visible.find((v) => v.cell.h3Index === opts.hoveredHexH3) : undefined;
  if (hc) {
    const label = `${formatLandmark(hc.cell)} · ${String(hc.cell.elevationM)}m`;
    ctx.setFont("bold 11px ui-sans-serif, system-ui, sans-serif");
    const tw = ctx.measureTextWidth(label);
    ctx.setFill("rgba(7, 17, 29, 0.9)");
    ctx.beginPath();
    ctx.roundRect(hc.cx - tw / 2 - 7, hc.cy - 44 * camera.zoom, tw + 14, 19, 6);
    ctx.fill();
    ctx.setFill("#e2e8f0");
    ctx.fillText(label, hc.cx - tw / 2, hc.cy - 44 * camera.zoom + 13);
  }
  return visible.length;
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
  drawBackdrop(ctx, width, height);
  const alphas = tierAlphas(camera.zoom);
  let visibleCount = 0;
  if (alphas.regional > 0.02) {
    ctx.save?.(); ctx.setAlpha?.(alphas.regional);
    renderRegionalLayer(ctx, state, camera, width, height, opts.timeMs, opts.reducedMotion, alphas.tactical < 0.15);
    ctx.restore?.();
  }
  if (alphas.tactical > 0.02) {
    ctx.save?.(); ctx.setAlpha?.(alphas.tactical);
    visibleCount = drawTacticalTier(ctx, state, camera, width, height, opts);
    ctx.restore?.();
  }
  if (alphas.earth > 0.02) {
    ctx.save?.(); ctx.setAlpha?.(alphas.earth);
    renderEarthLayer(ctx, opts.planetOverview, width, height, opts.timeMs, opts.reducedMotion, opts.hoveredSectorId ?? null);
    ctx.restore?.();
  }
  if (alphas.earth < 0.8) drawAtmosphereAndWeather(ctx, state, width, height, opts.timeMs, opts.reducedMotion);
  return visibleCount;
}
