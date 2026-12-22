import type { Canvas2DSink } from "./canvas-port.js";
import { axialToWorld, type CameraState, HEX_RADIUS, ISO_Y_SCALE, screenToWorld, worldToScreen } from "./renderer-geometry.js";
import { getSprite } from "./sprite-atlas.js";
import type { MapHexCell } from "./types.js";

function cellHash(q: number, r: number): number {
  const n = Math.sin(q * 127.1 + r * 311.7) * 43758.5453;
  return n - Math.floor(n);
}

function occupiedSet(cells: readonly MapHexCell[]): Set<string> {
  const out = new Set<string>();
  for (const c of cells) out.add(`${String(c.q)},${String(c.r)}`);
  return out;
}

function viewportAxialBounds(camera: CameraState, width: number, height: number, pad: number): { qMin: number; qMax: number; rMin: number; rMax: number } {
  const tl = screenToWorld(0, 0, camera, width, height);
  const br = screenToWorld(width, height, camera, width, height);
  const rowStep = HEX_RADIUS * 1.5 * ISO_Y_SCALE;
  const colStep = HEX_RADIUS * Math.sqrt(3);
  return {
    qMin: Math.floor(tl.x / colStep) - pad,
    qMax: Math.ceil(br.x / colStep) + pad,
    rMin: Math.floor(tl.y / rowStep) - pad,
    rMax: Math.ceil(br.y / rowStep) + pad,
  };
}

function traceHex(ctx: Canvas2DSink, cx: number, cy: number, r: number): readonly { x: number; y: number }[] {
  const pts: { x: number; y: number }[] = [];
  ctx.beginPath();
  for (let i = 0; i < 6; i += 1) {
    const a = (Math.PI / 180) * (60 * i - 30);
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r * ISO_Y_SCALE;
    pts.push({ x, y });
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath();
  return pts;
}

function drawOuterPrism(ctx: Canvas2DSink, cx: number, cy: number, r: number, z: number, tactical: boolean): void {
  const h = tactical ? 6 * z : 0;
  const topY = cy - h;
  const top = traceHex(ctx, cx, topY, r);
  ctx.setFill("#0e131b"); ctx.fill();
  ctx.setStroke("rgba(38, 52, 72, 0.45)", tactical ? 0.85 : 0.6); ctx.stroke();
  if (!tactical || !top[1] || !top[2] || !top[3]) return;
  const bx1 = cx + Math.cos((Math.PI / 180) * 30) * r; const by1 = cy + Math.sin((Math.PI / 180) * 30) * r * ISO_Y_SCALE;
  const bx2 = cx + Math.cos((Math.PI / 180) * 90) * r; const by2 = cy + Math.sin((Math.PI / 180) * 90) * r * ISO_Y_SCALE;
  const bx3 = cx + Math.cos((Math.PI / 180) * 150) * r; const by3 = cy + Math.sin((Math.PI / 180) * 150) * r * ISO_Y_SCALE;
  ctx.beginPath(); ctx.moveTo(top[2].x, top[2].y); ctx.lineTo(top[3].x, top[3].y); ctx.lineTo(bx3, by3); ctx.lineTo(bx2, by2); ctx.closePath();
  ctx.setFill("#090d13"); ctx.fill();
  ctx.beginPath(); ctx.moveTo(top[1].x, top[1].y); ctx.lineTo(top[2].x, top[2].y); ctx.lineTo(bx2, by2); ctx.lineTo(bx1, by1); ctx.closePath();
  ctx.setFill("#0b1017"); ctx.fill();
}

export function drawOuterHorizonHexes(
  ctx: Canvas2DSink, cells: readonly MapHexCell[], camera: CameraState,
  width: number, height: number, tactical: boolean,
): void {
  const occupied = occupiedSet(cells);
  const b = viewportAxialBounds(camera, width, height, 2);
  const r = HEX_RADIUS * camera.zoom * (tactical ? 1.0 : 1.04);
  const cap = tactical ? 650 : 900;
  let count = 0;
  for (let row = b.rMin; row <= b.rMax && count < cap; row += 1) {
    for (let q = b.qMin; q <= b.qMax && count < cap; q += 1) {
      if (occupied.has(`${String(q)},${String(row)}`)) continue;
      const w = axialToWorld(q, row);
      const s = worldToScreen(w.x, w.y, camera, width, height);
      drawOuterPrism(ctx, s.x, s.y, r, camera.zoom, tactical);
      count += 1;
    }
  }
}

export function drawOuterHorizonFog(
  ctx: Canvas2DSink, cells: readonly MapHexCell[], camera: CameraState,
  width: number, height: number, timeMs: number, reducedMotion: boolean, tactical: boolean,
): void {
  const cloudImg = getSprite("fx-fog-cloud");
  if (!cloudImg || !ctx.drawCanvasImage) return;
  const occupied = occupiedSet(cells);
  const b = viewportAxialBounds(camera, width, height, 3);
  const step = tactical ? 2 : 3;
  const size = HEX_RADIUS * camera.zoom * (tactical ? 6.4 : 10.5);
  const driftX = reducedMotion ? 0 : Math.sin(timeMs / (tactical ? 6500 : 9200)) * 14 * camera.zoom;
  const driftY = reducedMotion ? 0 : Math.cos(timeMs / (tactical ? 8100 : 10800)) * 7 * camera.zoom;
  const drawn = new Set<string>();
  for (let row = b.rMin; row <= b.rMax; row += 1) {
    for (let q = b.qMin; q <= b.qMax; q += 1) {
      if (occupied.has(`${String(q)},${String(row)}`)) continue;
      const key = `${String(Math.floor(q / step))},${String(Math.floor(row / step))}`;
      if (drawn.has(key)) continue;
      drawn.add(key);
      const w = axialToWorld(q, row);
      const s = worldToScreen(w.x, w.y, camera, width, height);
      const h = cellHash(q, row);
      ctx.save?.(); ctx.setAlpha?.(tactical ? 0.84 : 0.82);
      ctx.drawCanvasImage(cloudImg, s.x + driftX * (0.5 + h * 0.6) - size * 0.5, s.y + driftY * (0.5 + h * 0.5) - size * 0.5, size, size);
      ctx.restore?.();
    }
  }
}
