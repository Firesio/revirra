import type { Canvas2DSink } from "./canvas-port.js";
import { type CellIndex, cellHash, cellIndexOf, coordKey } from "./cell-state.js";
import { drawIcon } from "./icons.js";
import { axialToWorld, type CameraState, HEX_RADIUS, type VisibleHex, worldToScreen } from "./renderer-geometry.js";
import { neighborCoordsForEdge } from "./renderer-territory.js";
import { getSprite } from "./sprite-atlas.js";
import type { MapHexCell, SectorBootstrap } from "./types.js";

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

function nextToCharted(cell: MapHexCell, index: CellIndex): boolean {
  for (let edge = 0; edge < 6; edge += 1) {
    const [q, r] = neighborCoordsForEdge(cell.q, cell.r, edge);
    if (index.get(coordKey(q, r))?.explored) return true;
  }
  return false;
}

/** The nearest uncharted ground: a plain "?" that says nothing about what is there. */
function drawUnknownMark(ctx: Canvas2DSink, x: number, y: number, zoom: number): void {
  ctx.save?.(); ctx.setAlpha?.(0.5);
  drawIcon(ctx, "question", x, y, Math.max(13, 17 * zoom), "#94a3b8");
  ctx.restore?.();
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
  const index = cellIndexOf(state.cells);
  const driftX = reducedMotion ? 0 : Math.sin(timeMs / 9000) * 16 * camera.zoom;
  const driftY = reducedMotion ? 0 : Math.cos(timeMs / 10500) * 8 * camera.zoom;
  const pad = HEX_RADIUS * 8 * camera.zoom;
  const drawn = new Set<string>();
  for (const cell of state.cells) {
    if (cell.explored) continue;
    const frontier = nextToCharted(cell, index);
    const key = frontier ? `f:${Math.floor(cell.q / 2)},${Math.floor(cell.r / 2)}` : `m:${Math.floor(cell.q / 3)},${Math.floor(cell.r / 3)}`;
    if (drawn.has(key)) continue;
    drawn.add(key);
    const w = axialToWorld(cell.q, cell.r);
    const s = worldToScreen(w.x, w.y, camera, width, height);
    if (s.x < -pad || s.x > width + pad || s.y < -pad || s.y > height + pad) continue;
    const h = cellHash(cell.q, cell.r);
    const size = HEX_RADIUS * camera.zoom * (frontier ? 6.5 : 10.5);
    drawCloudPuffFast(ctx, s.x + driftX * (0.6 + h * 0.6), s.y + driftY * (0.6 + h * 0.5), size, frontier ? 0.5 : 0.55, cloudImg);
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
  const index = cellIndexOf(allCells);
  const driftX = reducedMotion ? 0 : Math.sin(timeMs / 6200) * 14 * zoom;
  const driftY = reducedMotion ? 0 : Math.cos(timeMs / 7800) * 7 * zoom;
  const drawn = new Set<string>();
  for (const item of visible) {
    const c = item.cell;
    if (c.explored) continue;
    const frontier = nextToCharted(c, index);
    const key = frontier ? `f:${c.q},${c.r}` : `m:${Math.floor(c.q / 2)},${Math.floor(c.r / 2)}`;
    if (drawn.has(key)) continue;
    drawn.add(key);
    const h = cellHash(c.q, c.r);
    const alpha = (1 - Math.max(0, Math.min(1, c.revealAlpha))) * (frontier ? 0.5 : 0.62);
    const size = HEX_RADIUS * zoom * (frontier ? 3.8 : 6.2);
    drawCloudPuffFast(ctx, item.cx + driftX * (0.6 + h * 0.6), item.cy - 18 * zoom + driftY * (0.5 + h * 0.4), size, alpha, cloudImg);
  }
  for (const item of visible) {
    if (!item.cell.explored && nextToCharted(item.cell, index)) drawUnknownMark(ctx, item.cx, item.cy - 8 * zoom, zoom);
  }
}
