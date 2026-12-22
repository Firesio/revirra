import type { Canvas2DSink } from "./canvas-port.js";
import { axialToWorld, type CameraState, HEX_RADIUS, type VisibleHex, worldToScreen } from "./renderer-geometry.js";
import { getSprite } from "./sprite-atlas.js";
import type { MapHexCell, SectorBootstrap } from "./types.js";

function cellHash(q: number, r: number): number {
  const n = Math.sin(q * 127.1 + r * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

function drawCloudPuffFast(ctx: Canvas2DSink, x: number, y: number, size: number, alpha: number, cloudImg: object | null): void {
  if (cloudImg && ctx.drawCanvasImage) {
    ctx.save?.();
    ctx.setAlpha?.(alpha);
    ctx.drawCanvasImage(cloudImg, x - size * 0.5, y - size * 0.5, size, size);
    ctx.restore?.();
    return;
  }
  ctx.setFill(`rgba(38, 46, 58, ${(alpha * 0.65).toFixed(2)})`);
  ctx.beginPath(); ctx.arc(x, y, size * 0.36, 0, Math.PI * 2); ctx.fill();
}

function buildExploredSet(cells: readonly MapHexCell[]): Set<string> {
  const s = new Set<string>();
  for (const c of cells) if (c.explored) s.add(`${c.q},${c.r}`);
  return s;
}

function hasExploredNeighbor(cell: MapHexCell, explored: Set<string>): boolean {
  for (let dq = -1; dq <= 1; dq += 1) {
    for (let dr = -1; dr <= 1; dr += 1) {
      if (dq !== 0 || dr !== 0) { if (explored.has(`${cell.q + dq},${cell.r + dr}`)) return true; }
    }
  }
  return false;
}

function drawHiddenPoiPing(ctx: Canvas2DSink, cell: MapHexCell, x: number, y: number, timeMs: number, reducedMotion: boolean): void {
  if (!cell.poi) return;
  const phase = reducedMotion ? 0.6 : ((timeMs / 2000 + cellHash(cell.q, cell.r) * 3) % 1);
  if (phase > 0.6 && !reducedMotion) return;
  const alpha = reducedMotion ? 0.45 : Math.sin((phase / 0.6) * Math.PI) * 0.6;
  const rgb = cell.poi.kind === "bio_vault" ? "45, 212, 191" : cell.poi.kind === "clean_spring" ? "56, 189, 248" : "245, 158, 11";
  ctx.setFill(`rgba(${rgb}, ${(alpha * 0.9).toFixed(2)})`);
  ctx.beginPath(); ctx.arc(x, y, 2.2, 0, Math.PI * 2); ctx.fill();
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
  const driftX = reducedMotion ? 0 : Math.sin(timeMs / 9000) * 16 * camera.zoom;
  const driftY = reducedMotion ? 0 : Math.cos(timeMs / 10500) * 8 * camera.zoom;
  const pad = HEX_RADIUS * 8 * camera.zoom;
  const drawn = new Set<string>();
  for (const cell of state.cells) {
    if (cell.explored) continue;
    const frontier = hasExploredNeighbor(cell, exploredSet);
    const key = frontier ? `f:${Math.floor(cell.q / 2)},${Math.floor(cell.r / 2)}` : `m:${Math.floor(cell.q / 3)},${Math.floor(cell.r / 3)}`;
    if (drawn.has(key)) continue;
    drawn.add(key);
    const w = axialToWorld(cell.q, cell.r);
    const s = worldToScreen(w.x, w.y, camera, width, height);
    if (s.x < -pad || s.x > width + pad || s.y < -pad || s.y > height + pad) continue;
    const h = cellHash(cell.q, cell.r);
    const size = HEX_RADIUS * camera.zoom * (frontier ? 6.5 : 10.5);
    drawCloudPuffFast(ctx, s.x + driftX * (0.6 + h * 0.6), s.y + driftY * (0.6 + h * 0.5), size, frontier ? 0.65 : 0.85, cloudImg);
  }
  for (const cell of state.cells) {
    if (cell.explored || !cell.poi) continue;
    const w = axialToWorld(cell.q, cell.r);
    const s = worldToScreen(w.x, w.y, camera, width, height);
    if (s.x >= -pad && s.x <= width + pad && s.y >= -pad && s.y <= height + pad) drawHiddenPoiPing(ctx, cell, s.x, s.y, timeMs, reducedMotion);
  }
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
  const driftX = reducedMotion ? 0 : Math.sin(timeMs / 6200) * 14 * zoom;
  const driftY = reducedMotion ? 0 : Math.cos(timeMs / 7800) * 7 * zoom;
  const drawn = new Set<string>();
  for (const item of visible) {
    const c = item.cell;
    if (c.explored) continue;
    const frontier = hasExploredNeighbor(c, exploredSet);
    const key = frontier ? `f:${c.q},${c.r}` : `m:${Math.floor(c.q / 2)},${Math.floor(c.r / 2)}`;
    if (drawn.has(key)) continue;
    drawn.add(key);
    const h = cellHash(c.q, c.r);
    const alpha = (1 - Math.max(0, Math.min(1, c.revealAlpha))) * (frontier ? 0.72 : 0.9);
    const size = HEX_RADIUS * zoom * (frontier ? 3.8 : 6.2);
    drawCloudPuffFast(ctx, item.cx + driftX * (0.6 + h * 0.6), item.cy - 18 * zoom + driftY * (0.5 + h * 0.4), size, alpha, cloudImg);
  }
}
