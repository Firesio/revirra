import { axialToWorld, type CameraState } from "./renderer-geometry.js";
import type { HighlightItem, SectorBootstrap, ViewTier } from "./types.js";

export const MIN_CAMERA_ZOOM = 0.06;
export const MAX_CAMERA_ZOOM = 2.4;

export interface CameraFlyTarget {
  readonly fromX: number;
  readonly fromY: number;
  readonly fromZoom: number;
  readonly toX: number;
  readonly toY: number;
  readonly toZoom: number;
  readonly startMs: number;
  readonly durationMs: number;
}

export interface AutoDirectorTarget {
  readonly h3Index: string;
  readonly unitId?: string;
  readonly reason: string;
  readonly priority: number;
}

export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1.0;
  return Math.max(MIN_CAMERA_ZOOM, Math.min(MAX_CAMERA_ZOOM, zoom));
}

export function resolveViewTier(zoom: number, current?: ViewTier): ViewTier {
  if (current === "earth") {
    if (zoom >= 0.21) return zoom >= 0.65 ? "tactical" : "regional";
    return "earth";
  }
  if (current === "tactical") {
    if (zoom < 0.56) return zoom < 0.17 ? "earth" : "regional";
    return "tactical";
  }
  if (zoom < 0.17) return "earth";
  if (zoom >= 0.64) return "tactical";
  return "regional";
}

export function tierAlphas(zoom: number): { readonly earth: number; readonly regional: number; readonly tactical: number } {
  const earth = zoom <= 0.14 ? 1 : zoom >= 0.22 ? 0 : (0.22 - zoom) / 0.08;
  const tactical = zoom >= 0.68 ? 1 : zoom <= 0.56 ? 0 : (zoom - 0.56) / 0.12;
  const regional = Math.max(0, Math.min(1, 1 - earth - tactical * 0.92));
  return { earth, regional, tactical };
}

export function panCameraByScreenDelta(camera: CameraState, dxScreen: number, dyScreen: number): CameraState {
  return {
    x: camera.x - dxScreen / camera.zoom,
    y: camera.y - dyScreen / camera.zoom,
    zoom: camera.zoom,
  };
}

export interface WheelZoomOptions {
  readonly isPinch?: boolean;
  readonly deltaMode?: number;
}

export function zoomCameraByWheel(
  camera: CameraState,
  deltaY: number,
  anchor?: { readonly sx: number; readonly sy: number; readonly width: number; readonly height: number },
  opts?: WheelZoomOptions,
): CameraState {
  if (!Number.isFinite(deltaY) || deltaY === 0) return camera;
  const modeScale = opts?.deltaMode === 1 ? 16 : opts?.deltaMode === 2 ? 120 : 1;
  const clamped = Math.max(-180, Math.min(180, deltaY * modeScale));
  const sensitivity = opts?.isPinch ? 0.01 : 0.0018;
  const factor = Math.exp(-clamped * sensitivity);
  const nextZoom = clampZoom(camera.zoom * factor);
  if (!anchor || nextZoom === camera.zoom) {
    return { ...camera, zoom: nextZoom };
  }
  const wx = (anchor.sx - anchor.width / 2) / camera.zoom + camera.x;
  const wy = (anchor.sy - anchor.height / 2) / camera.zoom + camera.y;
  return {
    x: wx - (anchor.sx - anchor.width / 2) / nextZoom,
    y: wy - (anchor.sy - anchor.height / 2) / nextZoom,
    zoom: nextZoom,
  };
}

export function createFlyToCamera(
  from: CameraState,
  to: CameraState,
  nowMs: number,
  reducedMotion: boolean,
  durationMs = 620,
): { readonly camera: CameraState; readonly fly: CameraFlyTarget | null } {
  const clamped: CameraState = { x: to.x, y: to.y, zoom: clampZoom(to.zoom) };
  if (reducedMotion) {
    return { camera: clamped, fly: null };
  }
  return {
    camera: from,
    fly: { fromX: from.x, fromY: from.y, fromZoom: from.zoom, toX: clamped.x, toY: clamped.y, toZoom: clamped.zoom, startMs: nowMs, durationMs },
  };
}

export function createFlyToTarget(
  camera: CameraState,
  state: SectorBootstrap,
  h3Index: string,
  nowMs: number,
  reducedMotion: boolean,
  minZoom = 1.05,
): { readonly camera: CameraState; readonly fly: CameraFlyTarget | null } {
  const cell = state.cells.find((c) => c.h3Index === h3Index);
  if (cell === undefined) {
    return { camera, fly: null };
  }
  const dest = axialToWorld(cell.q, cell.r);
  return createFlyToCamera(camera, { x: dest.x, y: dest.y, zoom: Math.max(minZoom, camera.zoom) }, nowMs, reducedMotion, 650);
}

export function stepCameraFly(fly: CameraFlyTarget, nowMs: number): { readonly camera: CameraState; readonly done: boolean } {
  const rawT = fly.durationMs <= 0 ? 1 : (nowMs - fly.startMs) / fly.durationMs;
  const clamped = Math.max(0, Math.min(1, rawT));
  const eased = clamped < 0.5 ? 4 * clamped * clamped * clamped : 1 - Math.pow(-2 * clamped + 2, 3) / 2;
  return {
    camera: {
      x: fly.fromX + (fly.toX - fly.fromX) * eased,
      y: fly.fromY + (fly.toY - fly.fromY) * eased,
      zoom: fly.fromZoom + (fly.toZoom - fly.fromZoom) * eased,
    },
    done: clamped >= 1,
  };
}

function scoreAutoDirectorCandidates(sector: SectorBootstrap, highlights: readonly HighlightItem[]): AutoDirectorTarget[] {
  const candidates: AutoDirectorTarget[] = [];
  for (const item of highlights) {
    const stormBoost = sector.weather !== "clear" && item.category === "dilemma" ? 12 : 0;
    const vaultBoost = item.title.toLowerCase().includes("bio-vault") ? 8 : 0;
    candidates.push({ h3Index: item.h3Index, unitId: item.unitId, reason: item.title, priority: item.score + stormBoost + vaultBoost });
  }
  for (const cell of sector.cells) {
    if (cell.poi?.kind === "bio_vault") {
      candidates.push({ h3Index: cell.h3Index, reason: cell.poi.intactCryoCore === true ? `${cell.poi.label} (intact)` : `${cell.poi.label} (stripped)`, priority: cell.poi.intactCryoCore === true ? 74 : 84 });
    }
  }
  candidates.sort((a, b) => b.priority - a.priority);
  return candidates;
}

export function pickAutoDirectorTarget(
  sector: SectorBootstrap,
  highlights: readonly HighlightItem[],
  visitedH3: readonly string[],
): AutoDirectorTarget | null {
  const ranked = scoreAutoDirectorCandidates(sector, highlights);
  if (ranked.length === 0) return null;
  const fresh = ranked.find((c) => !visitedH3.includes(c.h3Index));
  return fresh ?? ranked[0] ?? null;
}
