import { axialToWorld, type ScreenPoint } from "./renderer-geometry.js";
import type { UnitView } from "./types.js";

interface UnitMotionTrack {
  targetH3: string;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  startMs: number;
  durationMs: number;
}

const tracks = new Map<string, UnitMotionTrack>();

export function getInterpolatedUnitWorldPos(unit: UnitView, timeMs: number, reducedMotion: boolean): ScreenPoint {
  const dest = axialToWorld(unit.q, unit.r);
  if (reducedMotion) {
    tracks.delete(unit.unitId);
    return dest;
  }
  const existing = tracks.get(unit.unitId);
  if (!existing) {
    tracks.set(unit.unitId, { targetH3: unit.h3Index, fromX: dest.x, fromY: dest.y, toX: dest.x, toY: dest.y, startMs: timeMs, durationMs: 0 });
    return dest;
  }
  if (existing.targetH3 !== unit.h3Index) {
    const cur = stepTrack(existing, timeMs);
    tracks.set(unit.unitId, { targetH3: unit.h3Index, fromX: cur.x, fromY: cur.y, toX: dest.x, toY: dest.y, startMs: timeMs, durationMs: 700 });
    return cur;
  }
  return stepTrack(existing, timeMs);
}

function stepTrack(t: UnitMotionTrack, nowMs: number): ScreenPoint {
  if (t.durationMs <= 0) return { x: t.toX, y: t.toY };
  const raw = Math.max(0, Math.min(1, (nowMs - t.startMs) / t.durationMs));
  const eased = 1 - Math.pow(1 - raw, 3);
  return { x: t.fromX + (t.toX - t.fromX) * eased, y: t.fromY + (t.toY - t.fromY) * eased };
}
