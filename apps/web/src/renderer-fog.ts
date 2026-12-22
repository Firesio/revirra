import type { Canvas2DSink } from "./canvas-port.js";
import { axialToWorld, type CameraState, HEX_RADIUS, type VisibleHex, worldToScreen } from "./renderer-geometry.js";
import { getSprite } from "./sprite-atlas.js";
import type { MapHexCell, SectorBootstrap } from "./types.js";

function cellHash(q: number, r: number): number {
  const n = Math.sin(q * 127.1 + r * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

function drawSoftCloudPuff(
  ctx: Canvas2DSink,
  x: number,
  y: number,
  size: number,
  alpha: number,
  cloudImg: object | null,
  warmTint: boolean,
): void {
  if (cloudImg && ctx.drawCanvasImage) {
    ctx.save?.();
    if (ctx.setRadialGradientFill) {
      ctx.setRadialGradientFill(x, y, size * 0.05, x, y, size * 0.48, [
        { offset: 0, color: warmTint ? `rgba(82, 70, 56, ${(alpha * 0.42).toFixed(2)})` : `rgba(54, 66, 84, ${(alpha * 0.44).toFixed(2)})` },
        { offset: 1, color: "rgba(18, 22, 28, 0)" },
      ]);
      ctx.beginPath(); ctx.arc(x, y, size * 0.48, 0, Math.PI * 2); ctx.fill();
    }
    ctx.setAlpha?.(Math.min(1, alpha * 1.12));
    ctx.drawCanvasImage(cloudImg, x - size * 0.5, y - size * 0.5, size, size);
    ctx.restore?.();
    return;
  }
  if (!ctx.setRadialGradientFill) {
    ctx.setFill(warmTint ? "rgba(38, 32, 26, 0.5)" : "rgba(18, 24, 32, 0.56)");
    ctx.beginPath();
    ctx.arc(x, y, size * 0.38, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  const r = size * 0.5;
  ctx.setRadialGradientFill(x, y, r * 0.08, x, y, r, [
    { offset: 0, color: warmTint ? `rgba(58, 46, 36, ${(alpha * 0.92).toFixed(2)})` : `rgba(26, 33, 42, ${(alpha * 0.92).toFixed(2)})` },
    { offset: 0.55, color: warmTint ? `rgba(32, 27, 23, ${(alpha * 0.62).toFixed(2)})` : `rgba(14, 19, 26, ${(alpha * 0.64).toFixed(2)})` },
    { offset: 1, color: "rgba(8, 11, 16, 0)" },
  ]);
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
}

function drawFrontierRing(ctx: Canvas2DSink, cell: MapHexCell, x: number, y: number, r: number, timeMs: number, reducedMotion: boolean): void {
  const pulse = reducedMotion ? 0.36 : 0.28 + 0.14 * Math.sin(timeMs / 950 + cell.q * 0.8 + cell.r * 0.5);
  ctx.setStroke(`rgba(45, 212, 191, ${pulse.toFixed(2)})`, 1.4);
  ctx.beginPath();
  ctx.arc(x, y, r * 1.08, 0, Math.PI * 2);
  ctx.stroke();
}

function drawHiddenPoiPing(ctx: Canvas2DSink, cell: MapHexCell, x: number, y: number, timeMs: number, reducedMotion: boolean): void {
  if (!cell.poi) return;
  const phase = reducedMotion ? 0.65 : ((timeMs / 1800 + cellHash(cell.q, cell.r) * 3) % 1);
  if (phase > 0.62 && !reducedMotion) return;
  const alpha = reducedMotion ? 0.45 : Math.sin((phase / 0.62) * Math.PI) * 0.55;
  const color = cell.poi.kind === "bio_vault" ? "45, 212, 191" : cell.poi.kind === "clean_spring" ? "56, 189, 248" : "245, 158, 11";
  ctx.setFill(`rgba(${color}, ${(alpha * 0.9).toFixed(2)})`);
  ctx.beginPath();
  ctx.arc(x, y, 2.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.setStroke(`rgba(${color}, ${(alpha * 0.55).toFixed(2)})`, 1.1);
  ctx.beginPath();
  ctx.arc(x, y, 3.5 + phase * 12, 0, Math.PI * 2);
  ctx.stroke();
}

function buildExploredSet(cells: readonly MapHexCell[]): Set<string> {
  const s = new Set<string>();
  for (const c of cells) if (c.explored) s.add(`${c.q},${c.r}`);
  return s;
}

function hasExploredNeighbor(cell: MapHexCell, explored: Set<string>): boolean {
  for (let dq = -1; dq <= 1; dq += 1) {
    for (let dr = -1; dr <= 1; dr += 1) {
      if (dq === 0 && dr === 0) continue;
      if (explored.has(`${cell.q + dq},${cell.r + dr}`)) return true;
    }
  }
  return false;
}

function drawRegionalFogFrontiers(
  ctx: Canvas2DSink,
  cells: readonly MapHexCell[],
  exploredSet: Set<string>,
  camera: CameraState,
  width: number,
  height: number,
  pad: number,
  timeMs: number,
  reducedMotion: boolean,
): void {
  for (const cell of cells) {
    if (cell.explored) continue;
    const w = axialToWorld(cell.q, cell.r);
    const s = worldToScreen(w.x, w.y, camera, width, height);
    if (s.x < -pad || s.x > width + pad || s.y < -pad || s.y > height + pad) continue;
    drawHiddenPoiPing(ctx, cell, s.x, s.y, timeMs, reducedMotion);
    if (hasExploredNeighbor(cell, exploredSet)) {
      drawFrontierRing(ctx, cell, s.x, s.y, HEX_RADIUS * camera.zoom * 0.55, timeMs, reducedMotion);
    }
  }
}

export function drawRegionalFogOverlay(
  ctx: Canvas2DSink,
  state: SectorBootstrap,
  camera: CameraState,
  width: number,
  height: number,
  timeMs: number,
  reducedMotion: boolean,
): void {
  const cloudImg = getSprite("fx-fog-cloud");
  const exploredSet = buildExploredSet(state.cells);
  const driftX = reducedMotion ? 0 : Math.sin(timeMs / 8200) * 18 * camera.zoom;
  const driftY = reducedMotion ? 0 : Math.cos(timeMs / 9600) * 10 * camera.zoom;
  const pad = HEX_RADIUS * 5 * camera.zoom;
  for (const cell of state.cells) {
    if (cell.explored) continue;
    const h = cellHash(cell.q, cell.r);
    const frontier = hasExploredNeighbor(cell, exploredSet);
    if (!frontier && (cell.q + cell.r) % 2 !== 0 && h < 0.72) continue;
    const w = axialToWorld(cell.q, cell.r);
    const s = worldToScreen(w.x, w.y, camera, width, height);
    if (s.x < -pad || s.x > width + pad || s.y < -pad || s.y > height + pad) continue;
    const size = HEX_RADIUS * camera.zoom * (frontier ? 3.5 : 5.4 + h * 1.9);
    const ox = (h - 0.5) * 26 * camera.zoom + driftX * (0.6 + h * 0.7);
    const oy = (cellHash(cell.r, cell.q) - 0.5) * 18 * camera.zoom + driftY * (0.6 + h * 0.5);
    drawSoftCloudPuff(ctx, s.x + ox, s.y + oy, size, frontier ? 0.58 : 0.72, cloudImg, h > 0.62);
  }
  drawRegionalFogFrontiers(ctx, state.cells, exploredSet, camera, width, height, pad, timeMs, reducedMotion);
}

export function drawTacticalFogPass(
  ctx: Canvas2DSink,
  visible: readonly VisibleHex[],
  allCells: readonly MapHexCell[],
  zoom: number,
  timeMs: number,
  reducedMotion: boolean,
): void {
  const cloudImg = getSprite("fx-fog-cloud");
  const exploredSet = buildExploredSet(allCells);
  const driftX = reducedMotion ? 0 : Math.sin(timeMs / 5400) * 14 * zoom;
  const driftY = reducedMotion ? 0 : Math.cos(timeMs / 6800) * 7 * zoom;
  for (const item of visible) {
    const c = item.cell;
    if (c.explored) continue;
    const h = cellHash(c.q, c.r);
    const frontier = hasExploredNeighbor(c, exploredSet);
    const alpha = (1 - Math.max(0, Math.min(1, c.revealAlpha))) * (frontier ? 0.74 : 0.92);
    const size = HEX_RADIUS * zoom * (frontier ? 3.2 : 4.2 + h * 1.1);
    const ox = (h - 0.5) * 18 * zoom + driftX * (0.65 + h * 0.65);
    const oy = (cellHash(c.r, c.q) - 0.5) * 14 * zoom + driftY * (0.6 + h * 0.45);
    drawSoftCloudPuff(ctx, item.cx + ox, item.cy - 18 * zoom + oy, size, alpha, cloudImg, h > 0.56);
    if (h > 0.35) {
      drawSoftCloudPuff(ctx, item.cx - ox * 0.6, item.cy - 24 * zoom - oy * 0.5, size * 0.76, alpha * 0.68, cloudImg, h < 0.72);
    }
  }
}
