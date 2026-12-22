import type { MapHexCell, UnitView, WreckView } from "./types.js";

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
  // Uncharted ground is drawn flat: its height is something a survey reveals.
  if (!cell.explored) return 8;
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

const UNIT_SLOTS: Readonly<Record<number, readonly (readonly [number, number])[]>> = {
  2: [[-34, 12], [34, 12]],
  3: [[-44, 8], [0, 26], [44, 8]],
  4: [[-50, 0], [-20, 26], [20, 26], [50, 0]],
};

export function computeUnitSlotOffset(unit: UnitView, allUnits: readonly UnitView[], zoom: number): ScreenPoint {
  const peers = allUnits.filter((u) => u.h3Index === unit.h3Index).sort((a, b) => a.unitId.localeCompare(b.unitId));
  const count = peers.length;
  // Robots stop shrinking when zoomed out, so their spacing does too.
  const k = Math.max(0.85, zoom);
  // The front half of the hex is for robots, the back half for what is built there.
  if (count <= 1) return { x: 0, y: 14 * k };
  const idx = Math.max(0, peers.findIndex((u) => u.unitId === unit.unitId));
  const slot = UNIT_SLOTS[count]?.[idx];
  if (slot) return { x: slot[0] * k, y: slot[1] * k };
  const angle = (idx * Math.PI * 2) / count - Math.PI / 2;
  return { x: Math.cos(angle) * 46 * k, y: (Math.sin(angle) * 22 + 12) * k };
}

export function pickUnitAtScreen(
  units: readonly UnitView[],
  camera: CameraState,
  width: number,
  height: number,
  sx: number,
  sy: number,
): UnitView | null {
  const hitRadius = Math.max(26, 30 * camera.zoom);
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

/** The part of the screen the HUD leaves free, and how far the view may zoom. */
export interface FitView {
  readonly width: number;
  readonly height: number;
  readonly insetTop: number;
  readonly insetBottom: number;
  readonly insetX: number;
  readonly minZoom: number;
  readonly maxZoom: number;
}

function boundsOf(points: readonly ScreenPoint[]): { readonly cx: number; readonly cy: number; readonly w: number; readonly h: number } {
  const xs = points.map((p) => p.x); const ys = points.map((p) => p.y);
  const minX = Math.min(...xs); const maxX = Math.max(...xs); const minY = Math.min(...ys); const maxY = Math.max(...ys);
  return { cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, w: maxX - minX, h: maxY - minY };
}

type Frame = Omit<FitView, "minZoom" | "maxZoom">;

function fitZoom(w: number, h: number, view: Frame): number {
  return Math.min((view.width - view.insetX * 2) / (w + HEX_RADIUS * 3), (view.height - view.insetTop - view.insetBottom) / (h + HEX_RADIUS * 3));
}

/** The zoom at which these cells just fill the free part of the screen. */
export function fitZoomFor(cells: readonly MapHexCell[], view: Frame): number {
  if (cells.length === 0) return 0;
  const b = boundsOf(cells.map((c) => axialToWorld(c.q, c.r)));
  return fitZoom(b.w, b.h, view);
}

/** Frames the charted ground and the fleet as tightly as the view allows; the fleet wins when both do not fit. */
export function cameraForCharted(units: readonly UnitView[], cells: readonly MapHexCell[], view: FitView): CameraState {
  const fleet = units.map((u) => axialToWorld(u.q, u.r));
  const charted = [...cells.filter((c) => c.explored).map((c) => axialToWorld(c.q, c.r)), ...fleet];
  const everything = charted.length > 0 ? charted : cells.map((c) => axialToWorld(c.q, c.r));
  if (everything.length === 0) return { ...axialToWorld(2, 4), zoom: view.minZoom };
  const all = boundsOf(everything);
  const fit = fitZoom(all.w, all.h, view);
  const zoom = Math.max(view.minZoom, Math.min(view.maxZoom, fit));
  const focus = fit < view.minZoom && fleet.length > 0 ? boundsOf(fleet) : all;
  return { x: focus.cx, y: focus.cy - (view.insetTop - view.insetBottom) / 2 / zoom, zoom };
}
