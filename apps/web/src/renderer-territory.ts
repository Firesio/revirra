import type { Canvas2DSink } from "./canvas-port.js";
import { axialToWorld, type CameraState, elevationHeightPx, HEX_RADIUS, ISO_Y_SCALE, worldToScreen } from "./renderer-geometry.js";
import type { MapHexCell } from "./types.js";

const DEFAULT_TERRITORY_PALETTE = [
  "#2dd4bf",
  "#38bdf8",
  "#f59e0b",
  "#a78bfa",
  "#4ade80",
  "#fb7185",
  "#facc15",
  "#60a5fa",
] as const;

const EVEN_ROW_OFFSETS: readonly (readonly [number, number])[] = [
  [1, 0],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
];

const ODD_ROW_OFFSETS: readonly (readonly [number, number])[] = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 0],
  [0, -1],
  [1, -1],
];

export interface TerritoryOverlayOptions {
  readonly tactical: boolean;
  readonly showTerritory: boolean;
}

export function resolveTerritoryColor(nodeId: string, explicitColor?: string): string {
  if (explicitColor !== undefined && explicitColor.length > 0) return explicitColor;
  let hash = 0;
  for (let i = 0; i < nodeId.length; i += 1) {
    hash = (hash * 31 + nodeId.charCodeAt(i)) >>> 0;
  }
  return DEFAULT_TERRITORY_PALETTE[hash % DEFAULT_TERRITORY_PALETTE.length] ?? "#2dd4bf";
}

export function neighborCoordsForEdge(q: number, r: number, edgeIndex: number): readonly [number, number] {
  const parity = ((r % 2) + 2) % 2;
  const table = parity === 0 ? EVEN_ROW_OFFSETS : ODD_ROW_OFFSETS;
  const off = table[((edgeIndex % 6) + 6) % 6] ?? [0, 0];
  return [q + off[0], r + off[1]];
}

function hexTopVertices(cx: number, cy: number, radius: number): readonly { readonly x: number; readonly y: number }[] {
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i < 6; i += 1) {
    const a = (Math.PI / 180) * (60 * i - 30);
    pts.push({ x: cx + Math.cos(a) * radius, y: cy + Math.sin(a) * radius * ISO_Y_SCALE });
  }
  return pts;
}

function drawTintFill(ctx: Canvas2DSink, pts: readonly { readonly x: number; readonly y: number }[], color: string, alpha: number): void {
  const first = pts[0];
  if (!first) return;
  ctx.save?.();
  ctx.setAlpha?.(alpha);
  ctx.beginPath();
  ctx.moveTo(first.x, first.y);
  for (let i = 1; i < pts.length; i += 1) {
    const p = pts[i];
    if (p) ctx.lineTo(p.x, p.y);
  }
  ctx.closePath();
  ctx.setFill(color);
  ctx.fill();
  ctx.restore?.();
}

function drawCellTerritory(
  ctx: Canvas2DSink,
  cell: MapHexCell,
  cx: number,
  topY: number,
  radius: number,
  zoom: number,
  byCoord: ReadonlyMap<string, MapHexCell>,
  tactical: boolean,
): void {
  const nodeId = cell.territoryNodeId;
  if (!cell.explored || nodeId === undefined || nodeId.length === 0) return;
  const color = resolveTerritoryColor(nodeId, cell.territoryColor);
  const pts = hexTopVertices(cx, topY, radius * (tactical ? 0.99 : 1.02));
  drawTintFill(ctx, pts, color, tactical ? 0.13 : 0.18);
  ctx.save?.();
  ctx.setAlpha?.(0.92);
  ctx.setStroke(color, tactical ? Math.max(1.8, 2.4 * zoom) : 1.8);
  for (let edge = 0; edge < 6; edge += 1) {
    const [nq, nr] = neighborCoordsForEdge(cell.q, cell.r, edge);
    const neighbor = byCoord.get(`${String(nq)},${String(nr)}`);
    if (neighbor !== undefined && neighbor.explored && neighbor.territoryNodeId === nodeId) {
      continue;
    }
    const p1 = pts[edge];
    const p2 = pts[(edge + 1) % 6];
    if (!p1 || !p2) continue;
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();
  }
  ctx.restore?.();
}

function drawCompactConnectors(
  ctx: Canvas2DSink,
  allCells: readonly MapHexCell[],
  camera: CameraState,
  width: number,
  height: number,
  tactical: boolean,
): void {
  const clusters = new Map<string, Map<string, { sx: number; sy: number; count: number }>>();
  for (const cell of allCells) {
    if (!cell.explored || !cell.territoryGridTag || !cell.territoryNodeId) continue;
    const w = axialToWorld(cell.q, cell.r);
    const s = worldToScreen(w.x, w.y, camera, width, height);
    const sy = tactical ? s.y - elevationHeightPx(cell) * camera.zoom : s.y;
    const nodes = clusters.get(cell.territoryGridTag) ?? new Map<string, { sx: number; sy: number; count: number }>();
    const acc = nodes.get(cell.territoryNodeId) ?? { sx: 0, sy: 0, count: 0 };
    nodes.set(cell.territoryNodeId, { sx: acc.sx + s.x, sy: acc.sy + sy, count: acc.count + 1 });
    clusters.set(cell.territoryGridTag, nodes);
  }
  ctx.save?.();
  ctx.setStroke("#22d3ee", tactical ? 1.8 : 1.5);
  ctx.setLineDash?.([6, 5]);
  for (const nodes of clusters.values()) {
    const centroids = Array.from(nodes.values()).map((a) => ({ x: a.sx / a.count, y: a.sy / a.count }));
    for (let i = 0; i < centroids.length - 1; i += 1) {
      const a = centroids[i];
      const b = centroids[i + 1];
      if (!a || !b) continue;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
  }
  ctx.setLineDash?.([]);
  ctx.restore?.();
}

export function drawTerritoryOverlay(
  ctx: Canvas2DSink,
  allCells: readonly MapHexCell[],
  camera: CameraState,
  width: number,
  height: number,
  opts: TerritoryOverlayOptions,
): void {
  if (!opts.showTerritory) return;
  const byCoord = new Map<string, MapHexCell>();
  let anyTerritory = false;
  for (const cell of allCells) {
    byCoord.set(`${String(cell.q)},${String(cell.r)}`, cell);
    if (cell.explored && cell.territoryNodeId) anyTerritory = true;
  }
  if (!anyTerritory) return;
  const radius = HEX_RADIUS * camera.zoom;
  const pad = radius * 2.2;
  for (const cell of allCells) {
    if (!cell.explored || !cell.territoryNodeId) continue;
    const w = axialToWorld(cell.q, cell.r);
    const s = worldToScreen(w.x, w.y, camera, width, height);
    if (s.x < -pad || s.x > width + pad || s.y < -pad || s.y > height + pad) continue;
    const topY = opts.tactical ? s.y - elevationHeightPx(cell) * camera.zoom : s.y;
    drawCellTerritory(ctx, cell, s.x, topY, radius, camera.zoom, byCoord, opts.tactical);
  }
  drawCompactConnectors(ctx, allCells, camera, width, height, opts.tactical);
}
