import { axialToWorld, type CameraState } from "./renderer-geometry.js";
import type { HighlightItem, SectorBootstrap } from "./types.js";

export const MIN_CAMERA_ZOOM = 0.55;
export const MAX_CAMERA_ZOOM = 2.1;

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

export function panCameraByScreenDelta(
  camera: CameraState,
  dxScreen: number,
  dyScreen: number,
): CameraState {
  return {
    x: camera.x - dxScreen / camera.zoom,
    y: camera.y - dyScreen / camera.zoom,
    zoom: camera.zoom,
  };
}

export function zoomCameraByWheel(camera: CameraState, deltaY: number): CameraState {
  const factor = deltaY < 0 ? 1.09 : 0.92;
  return { ...camera, zoom: clampZoom(camera.zoom * factor) };
}

export function createFlyToTarget(
  camera: CameraState,
  state: SectorBootstrap,
  h3Index: string,
  nowMs: number,
  reducedMotion: boolean,
): { readonly camera: CameraState; readonly fly: CameraFlyTarget | null } {
  const cell = state.cells.find((c) => c.h3Index === h3Index);
  if (cell === undefined) {
    return { camera, fly: null };
  }
  const dest = axialToWorld(cell.q, cell.r);
  const toZoom = clampZoom(Math.max(0.95, camera.zoom));
  if (reducedMotion) {
    return { camera: { x: dest.x, y: dest.y, zoom: toZoom }, fly: null };
  }
  return {
    camera,
    fly: {
      fromX: camera.x,
      fromY: camera.y,
      fromZoom: camera.zoom,
      toX: dest.x,
      toY: dest.y,
      toZoom,
      startMs: nowMs,
      durationMs: 650,
    },
  };
}

export function stepCameraFly(
  fly: CameraFlyTarget,
  nowMs: number,
): { readonly camera: CameraState; readonly done: boolean } {
  const rawT = fly.durationMs <= 0 ? 1 : (nowMs - fly.startMs) / fly.durationMs;
  const clamped = Math.max(0, Math.min(1, rawT));
  const eased = 1 - Math.pow(1 - clamped, 3);
  return {
    camera: {
      x: fly.fromX + (fly.toX - fly.fromX) * eased,
      y: fly.fromY + (fly.toY - fly.fromY) * eased,
      zoom: fly.fromZoom + (fly.toZoom - fly.fromZoom) * eased,
    },
    done: clamped >= 1,
  };
}

function scoreAutoDirectorCandidates(
  sector: SectorBootstrap,
  highlights: readonly HighlightItem[],
): AutoDirectorTarget[] {
  const candidates: AutoDirectorTarget[] = [];
  for (const item of highlights) {
    const stormBoost = sector.weather !== "clear" && item.category === "dilemma" ? 12 : 0;
    const vaultBoost = item.title.toLowerCase().includes("bio-vault") ? 8 : 0;
    candidates.push({
      h3Index: item.h3Index,
      unitId: item.unitId,
      reason: item.title,
      priority: item.score + stormBoost + vaultBoost,
    });
  }
  for (const cell of sector.cells) {
    if (cell.poi?.kind === "bio_vault") {
      candidates.push({
        h3Index: cell.h3Index,
        reason: cell.poi.intactCryoCore === true ? `${cell.poi.label} (intact cryo-core)` : `${cell.poi.label} (cryo-stripped)`,
        priority: cell.poi.intactCryoCore === true ? 74 : 84,
      });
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
