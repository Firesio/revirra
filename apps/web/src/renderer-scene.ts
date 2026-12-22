import type { Canvas2DSink } from "./canvas-port.js";
import { tierAlphas } from "./camera.js";
import { drawHoverTooltip, type HoverTarget } from "./hover-pick.js";
import { cellIndexOf } from "./cell-state.js";
import { drawUnitBubbles, pickUnitBubbles } from "./renderer-bubbles.js";
import { renderEarthLayer } from "./renderer-earth.js";
import { drawTacticalFogPass } from "./renderer-fog.js";
import { drawAtmosphereAndWeather } from "./renderer-fx.js";
import { type CameraState, cullVisibleHexes, elevationHeightPx, getUnitScreenPoint, type VisibleHex } from "./renderer-geometry.js";
import { drawOuterHorizonFog, drawOuterHorizonHexes } from "./renderer-horizon.js";
import { drawResolvedLabels, type FloatingLabelItem } from "./renderer-labels.js";
import { drawChangePopups } from "./renderer-popups.js";
import { renderRegionalLayer } from "./renderer-regional.js";
import { drawSites } from "./renderer-sites.js";
import { drawHexGround, drawHexHighlight } from "./renderer-terrain.js";
import { drawTerritoryOverlay } from "./renderer-territory.js";
import { drawUnitsLayer } from "./renderer-units.js";
import { getSprite } from "./sprite-atlas.js";
import type { PlanetOverview, SectorBootstrap, WreckView } from "./types.js";

export interface RenderDioramaOptions {
  readonly selectedUnitId: string | null;
  readonly selectedHexH3: string | null;
  readonly hoverTarget: HoverTarget | null;
  readonly planetOverview: PlanetOverview;
  readonly showBubbles: boolean;
  readonly showTerritory: boolean;
  readonly reducedMotion: boolean;
  readonly timeMs: number;
  readonly orbitalPingH3: string | null;
  /** Multiplies all map text, from the viewer's text size setting. */
  readonly textScale: number;
  /** Zoom where the sector view hands over to the ground view (`view-scale.ts`). */
  readonly split: number;
}

function drawWreckHusk(ctx: Canvas2DSink, wreck: WreckView, camera: CameraState, width: number, height: number, timeMs: number, reducedMotion: boolean): void {
  const pt = getUnitScreenPoint(wreck, camera, width, height);
  const z = camera.zoom; const x = pt.x; const y = pt.y - 12 * z;
  const img = getSprite("unit-wreck");
  if (img && ctx.drawCanvasImage) {
    const sz = 42 * z;
    ctx.drawCanvasImage(img, x - sz / 2, y - sz * 0.72, sz, sz);
  } else {
    ctx.setFill("#475569"); ctx.fillRect(x - 10 * z, y - 8 * z, 20 * z, 8 * z);
    ctx.setStroke("#f97316", 1.5); ctx.strokeRect(x - 10 * z, y - 8 * z, 20 * z, 8 * z);
  }
  const rise = reducedMotion ? 0 : ((timeMs / 800) % 1) * 14 * z;
  ctx.setFill("rgba(42, 48, 56, 0.5)");
  ctx.beginPath(); ctx.arc(x, y - 16 * z - rise, 6.5 * z, 0, Math.PI * 2); ctx.fill();
}

function drawOrbitalPingReticle(ctx: Canvas2DSink, cx: number, cy: number, z: number, timeMs: number, reducedMotion: boolean): void {
  const pulse = reducedMotion ? 18 : 14 + ((timeMs / 45) % 14);
  ctx.setStroke("#f59e0b", 2.4);
  ctx.beginPath(); ctx.arc(cx, cy - 12 * z, pulse * z, 0, Math.PI * 2); ctx.stroke();
}

function drawBackdrop(ctx: Canvas2DSink, width: number, height: number): void {
  if (ctx.setLinearGradientFill) {
    ctx.setLinearGradientFill(0, 0, 0, height, [
      { offset: 0, color: "#090b0e" }, { offset: 0.55, color: "#121316" }, { offset: 1, color: "#07090c" },
    ]);
  } else {
    ctx.setFill("#0b0d11");
  }
  ctx.fillRect(0, 0, width, height);
}

function drawGroundAndFog(ctx: Canvas2DSink, state: SectorBootstrap, visible: readonly VisibleHex[], camera: CameraState, width: number, height: number, opts: RenderDioramaOptions): void {
  const index = cellIndexOf(state.cells);
  drawOuterHorizonHexes(ctx, state.cells, camera, width, height, true);
  for (const item of visible) drawHexGround(ctx, item.cell, item.cx, item.cy, camera.zoom, opts.timeMs, opts.reducedMotion, index);
  drawTerritoryOverlay(ctx, state.cells, camera, width, height, { tactical: true, showTerritory: opts.showTerritory });
  drawTacticalFogPass(ctx, visible, state.cells, camera.zoom, opts.timeMs, opts.reducedMotion);
  drawOuterHorizonFog(ctx, state.cells, camera, width, height, opts.timeMs, opts.reducedMotion, true);
}

/** Runs after the fog, so nothing standing on charted ground is dimmed by it. */
function drawCharted(ctx: Canvas2DSink, visible: readonly VisibleHex[], camera: CameraState, opts: RenderDioramaOptions, labels: FloatingLabelItem[]): void {
  const ht = opts.hoverTarget;
  for (const { cell, cx, cy } of visible) {
    const selected = cell.h3Index === opts.selectedHexH3;
    if (selected || (ht?.kind === "hex" && ht.h3Index === cell.h3Index)) drawHexHighlight(ctx, cell, cx, cy, camera.zoom);
    if (cell.explored) {
      drawSites(ctx, cell, cx, cy - elevationHeightPx(cell) * camera.zoom, {
        zoom: camera.zoom, timeMs: opts.timeMs, reducedMotion: opts.reducedMotion, selected, labels,
        hoveredPoi: ht?.kind === "poi" && ht.h3Index === cell.h3Index,
        hoveredStructureId: ht?.kind === "structure" ? ht.structureId : null,
      });
    }
    if (opts.orbitalPingH3 === cell.h3Index) drawOrbitalPingReticle(ctx, cx, cy, camera.zoom, opts.timeMs, opts.reducedMotion);
  }
}

function drawTacticalTier(ctx: Canvas2DSink, state: SectorBootstrap, camera: CameraState, width: number, height: number, opts: RenderDioramaOptions): number {
  const visible = cullVisibleHexes(state.cells, camera, width, height, 900);
  const labels: FloatingLabelItem[] = [];
  const hoveredUnitId = opts.hoverTarget?.kind === "unit" ? opts.hoverTarget.unitId : null;
  drawGroundAndFog(ctx, state, visible, camera, width, height, opts);
  drawCharted(ctx, visible, camera, opts, labels);
  for (const wreck of state.wrecks) drawWreckHusk(ctx, wreck, camera, width, height, opts.timeMs, opts.reducedMotion);
  const { anchors, bodies } = drawUnitsLayer(ctx, state, camera, width, height, { selectedUnitId: opts.selectedUnitId, hoveredUnitId, timeMs: opts.timeMs, reducedMotion: opts.reducedMotion, labels });
  const bubbles = opts.showBubbles ? pickUnitBubbles(state.units.filter((u) => u.unitId !== hoveredUnitId), opts.selectedUnitId, state.subtick, width < 700 ? 1 : 3) : [];
  const reserved = drawUnitBubbles(ctx, bubbles, anchors, width, opts.textScale);
  drawResolvedLabels(ctx, labels, width, height, opts.textScale, [...reserved, ...bodies]);
  drawChangePopups(ctx, state, camera, width, height, opts.timeMs, opts.reducedMotion, opts.textScale);
  drawHoverTooltip(ctx, opts.hoverTarget, state, visible, camera, width, height, opts.textScale);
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
  const alphas = tierAlphas(camera.zoom, opts.split);
  let visibleCount = 0;
  if (alphas.regional > 0.02) {
    ctx.save?.(); ctx.setAlpha?.(alphas.regional);
    renderRegionalLayer(ctx, state, camera, width, height, { ...opts, showLabels: alphas.tactical < 0.15 });
    ctx.restore?.();
  }
  if (alphas.tactical > 0.02) {
    ctx.save?.(); ctx.setAlpha?.(alphas.tactical);
    visibleCount = drawTacticalTier(ctx, state, camera, width, height, opts);
    ctx.restore?.();
  }
  if (alphas.earth > 0.02) {
    ctx.save?.(); ctx.setAlpha?.(alphas.earth);
    renderEarthLayer(ctx, opts.planetOverview, width, height, opts.timeMs, opts.reducedMotion, opts.hoverTarget?.kind === "sector" ? opts.hoverTarget.sectorId : null, opts.textScale);
    ctx.restore?.();
  }
  if (alphas.earth < 0.8) drawAtmosphereAndWeather(ctx, state, width, height, opts.timeMs, opts.reducedMotion);
  return visibleCount;
}
