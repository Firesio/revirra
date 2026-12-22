import type { MapHexCell, SectorBootstrap, UnitView, WreckView } from "./types.js";

export interface CameraState {
  x: number;
  y: number;
  zoom: number;
}

export interface ScreenPoint {
  readonly x: number;
  readonly y: number;
}

export interface VisibleHex {
  readonly cell: MapHexCell;
  readonly cx: number;
  readonly cy: number;
  readonly depth: number;
}

export const HEX_RADIUS = 64;
export const ISO_Y_SCALE = 0.58;

export function axialToWorld(q: number, r: number): ScreenPoint {
  const parity = ((r % 2) + 2) % 2;
  const x = HEX_RADIUS * Math.sqrt(3) * (q + parity * 0.5);
  const y = HEX_RADIUS * 1.5 * r * ISO_Y_SCALE;
  return { x, y };
}

export function worldToScreen(
  wx: number,
  wy: number,
  camera: CameraState,
  width: number,
  height: number,
): ScreenPoint {
  return {
    x: (wx - camera.x) * camera.zoom + width / 2,
    y: (wy - camera.y) * camera.zoom + height / 2,
  };
}

export function screenToWorld(
  sx: number,
  sy: number,
  camera: CameraState,
  width: number,
  height: number,
): ScreenPoint {
  return {
    x: (sx - width / 2) / camera.zoom + camera.x,
    y: (sy - height / 2) / camera.zoom + camera.y,
  };
}

export function elevationHeightPx(cell: MapHexCell): number {
  if (cell.isWater && !cell.fordableRuin) {
    return 4;
  }
  const normalized = Math.max(0, Math.min(110, cell.elevationM + 10));
  return 8 + Math.round((normalized / 110) * 24);
}

export function prioritizeVisibleHexes(
  visible: readonly VisibleHex[],
  width: number,
  height: number,
  maxHexes: number,
): VisibleHex[] {
  const cx = width / 2;
  const cy = height / 2;
  const ranked = [...visible].sort((a, b) => {
    if (a.cell.explored !== b.cell.explored) return a.cell.explored ? -1 : 1;
    const da = (a.cx - cx) * (a.cx - cx) + (a.cy - cy) * (a.cy - cy);
    const db = (b.cx - cx) * (b.cx - cx) + (b.cy - cy) * (b.cy - cy);
    return da - db;
  });
  return ranked.slice(0, maxHexes).sort((a, b) => a.depth - b.depth);
}

export function cullVisibleHexes(
  cells: readonly MapHexCell[],
  camera: CameraState,
  width: number,
  height: number,
  maxHexes = 150,
): VisibleHex[] {
  const pad = HEX_RADIUS * 2.2 * camera.zoom;
  const visible: VisibleHex[] = [];
  for (const cell of cells) {
    const world = axialToWorld(cell.q, cell.r);
    const screen = worldToScreen(world.x, world.y, camera, width, height);
    if (
      screen.x < -pad ||
      screen.x > width + pad ||
      screen.y < -pad ||
      screen.y > height + pad
    ) {
      continue;
    }
    visible.push({ cell, cx: screen.x, cy: screen.y, depth: cell.r * 100 + cell.q });
  }
  if (visible.length > maxHexes) {
    return prioritizeVisibleHexes(visible, width, height, maxHexes);
  }
  visible.sort((a, b) => a.depth - b.depth);
  return visible;
}

export function computeUnitSlotOffset(
  unit: UnitView,
  allUnits: readonly UnitView[],
  zoom: number,
): ScreenPoint {
  const peers = allUnits
    .filter((u) => u.h3Index === unit.h3Index)
    .sort((a, b) => a.unitId.localeCompare(b.unitId));
  const count = peers.length;
  if (count <= 1) {
    return { x: 0, y: 0 };
  }
  const idx = Math.max(0, peers.findIndex((u) => u.unitId === unit.unitId));
  if (count === 2) {
    const slot = idx === 0 ? [-32, 14] : [32, 14];
    return { x: (slot[0] ?? 0) * zoom, y: (slot[1] ?? 0) * zoom };
  }
  if (count === 3) {
    const slots = [[-40, 12], [0, 24], [40, 12]];
    const slot = slots[idx] ?? [0, 0];
    return { x: (slot[0] ?? 0) * zoom, y: (slot[1] ?? 0) * zoom };
  }
  if (count === 4) {
    const slots = [[-46, 4], [-18, 24], [18, 24], [46, 4]];
    const slot = slots[idx] ?? [0, 0];
    return { x: (slot[0] ?? 0) * zoom, y: (slot[1] ?? 0) * zoom };
  }
  const angle = (idx * Math.PI * 2) / count - Math.PI / 2;
  return { x: Math.cos(angle) * 42 * zoom, y: Math.sin(angle) * 22 * zoom + 12 * zoom };
}

export function pickUnitAtScreen(
  units: readonly UnitView[],
  camera: CameraState,
  width: number,
  height: number,
  sx: number,
  sy: number,
): UnitView | null {
  const hitRadius = Math.max(22, 26 * camera.zoom);
  let best: UnitView | null = null;
  let bestD2 = hitRadius * hitRadius;
  for (const unit of units) {
    const base = getUnitScreenPoint(unit, camera, width, height);
    const off = computeUnitSlotOffset(unit, units, camera.zoom);
    const dx = base.x + off.x - sx;
    const dy = base.y - 16 * camera.zoom + off.y - sy;
    const d2 = dx * dx + dy * dy;
    if (d2 <= bestD2) {
      bestD2 = d2;
      best = unit;
    }
  }
  return best;
}

export function pickHexAtScreen(
  visible: readonly VisibleHex[],
  camera: CameraState,
  sx: number,
  sy: number,
): MapHexCell | null {
  const hitR = HEX_RADIUS * 0.78 * camera.zoom;
  let best: MapHexCell | null = null;
  let bestDist = hitR * hitR;
  for (const item of visible) {
    const dx = item.cx - sx;
    const dy = (item.cy - sy) / ISO_Y_SCALE;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestDist) {
      bestDist = d2;
      best = item.cell;
    }
  }
  return best;
}

export function getUnitScreenPoint(
  unit: UnitView | WreckView,
  camera: CameraState,
  width: number,
  height: number,
): ScreenPoint {
  const world = axialToWorld(unit.q, unit.r);
  return worldToScreen(world.x, world.y, camera, width, height);
}

export function cameraForSectorCenter(cells: readonly MapHexCell[], zoom = 1.05): CameraState {
  if (cells.length === 0) {
    const fallback = axialToWorld(2, 4);
    return { x: fallback.x, y: fallback.y, zoom };
  }
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const cell of cells) {
    const pt = axialToWorld(cell.q, cell.r);
    if (pt.x < minX) minX = pt.x;
    if (pt.x > maxX) maxX = pt.x;
    if (pt.y < minY) minY = pt.y;
    if (pt.y > maxY) maxY = pt.y;
  }
  return { x: (minX + maxX) / 2, y: (minY + maxY) / 2, zoom };
}

export function cameraForFleetOrCenter(
  units: readonly UnitView[],
  cells: readonly MapHexCell[],
  zoom: number,
  blendWithSector = 0,
): CameraState {
  const sectorCenter = cameraForSectorCenter(cells, zoom);
  if (units.length === 0) return sectorCenter;
  let sumX = 0;
  let sumY = 0;
  for (const unit of units) {
    const pt = axialToWorld(unit.q, unit.r);
    sumX += pt.x;
    sumY += pt.y;
  }
  const fx = sumX / units.length;
  const fy = sumY / units.length;
  const t = Math.max(0, Math.min(1, blendWithSector));
  return { x: fx * (1 - t) + sectorCenter.x * t, y: fy * (1 - t) + sectorCenter.y * t, zoom };
}

export function cameraForHex(state: SectorBootstrap, h3Index: string, currentZoom: number): CameraState | null {
  const cell = state.cells.find((c) => c.h3Index === h3Index);
  if (cell === undefined) {
    return null;
  }
  const world = axialToWorld(cell.q, cell.r);
  return { x: world.x, y: world.y, zoom: Math.max(0.85, currentZoom) };
}
