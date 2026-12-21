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

export const HEX_RADIUS = 38;
export const ISO_Y_SCALE = 0.58;

export function axialToWorld(q: number, r: number): ScreenPoint {
  const x = HEX_RADIUS * Math.sqrt(3) * (q + (r % 2) * 0.5);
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
  visible.sort((a, b) => a.depth - b.depth);
  if (visible.length > maxHexes) {
    return visible.slice(0, maxHexes);
  }
  return visible;
}

export function pickUnitAtScreen(
  units: readonly UnitView[],
  camera: CameraState,
  width: number,
  height: number,
  sx: number,
  sy: number,
): UnitView | null {
  const hitRadius = Math.max(18, 24 * camera.zoom);
  for (const unit of units) {
    const world = axialToWorld(unit.q, unit.r);
    const screen = worldToScreen(world.x, world.y - 16, camera, width, height);
    const dx = screen.x - sx;
    const dy = screen.y - sy;
    if (dx * dx + dy * dy <= hitRadius * hitRadius) {
      return unit;
    }
  }
  return null;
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

export function cameraForHex(state: SectorBootstrap, h3Index: string, currentZoom: number): CameraState | null {
  const cell = state.cells.find((c) => c.h3Index === h3Index);
  if (cell === undefined) {
    return null;
  }
  const world = axialToWorld(cell.q, cell.r);
  return { x: world.x, y: world.y, zoom: Math.max(0.85, currentZoom) };
}
