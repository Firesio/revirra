/** Robots whose pins would touch share one pin with a count, so the sector view never piles up. */

import { axialToWorld, type CameraState, HEX_RADIUS, worldToScreen } from "./renderer-geometry.js";
import type { UnitView } from "./types.js";
import { resolveUnitStatus } from "./unit-status-badge.js";
import { pinRadius } from "./view-scale.js";

export interface UnitCluster {
  readonly x: number;
  readonly y: number;
  readonly units: readonly UnitView[];
  /** The robot that stands for the group: whoever needs attention, then whoever is busy. */
  readonly lead: UnitView;
}

function leadOf(units: readonly UnitView[]): UnitView | undefined {
  const rank = (u: UnitView): number => {
    const s = resolveUnitStatus(u);
    return s.alert ? 3 : s.pulse ? 2 : s.quiet ? 0 : 1;
  };
  return [...units].sort((a, b) => rank(b) - rank(a))[0];
}

interface Spot { readonly unit: UnitView; readonly x: number; readonly y: number }

/** Robots on one hex stand side by side; whether that leaves room for separate pins depends on the zoom. */
function pinSpots(units: readonly UnitView[], camera: CameraState, width: number, height: number): Spot[] {
  const byHex = new Map<string, UnitView[]>();
  for (const u of units) byHex.set(u.h3Index, [...(byHex.get(u.h3Index) ?? []), u]);
  const hexR = HEX_RADIUS * camera.zoom;
  return [...byHex.values()].flatMap((group) => group.map((unit, i) => {
    const w = axialToWorld(unit.q, unit.r);
    const s = worldToScreen(w.x, w.y, camera, width, height);
    const step = hexR * Math.min(0.84, 1.2 / Math.max(1, group.length - 1));
    return { unit, x: s.x + (i - (group.length - 1) / 2) * step, y: s.y + hexR * 0.24 };
  }));
}

export function clusterUnits(units: readonly UnitView[], camera: CameraState, width: number, height: number): UnitCluster[] {
  const reach = pinRadius(camera.zoom) * 1.95;
  const groups: { x: number; y: number; spots: Spot[] }[] = [];
  for (const spot of pinSpots(units, camera, width, height)) {
    const near = groups.find((g) => Math.hypot(g.x - spot.x, g.y - spot.y) < reach);
    if (!near) { groups.push({ x: spot.x, y: spot.y, spots: [spot] }); continue; }
    near.spots.push(spot);
    near.x = near.spots.reduce((sum, s) => sum + s.x, 0) / near.spots.length;
    near.y = near.spots.reduce((sum, s) => sum + s.y, 0) / near.spots.length;
  }
  return groups.flatMap(({ x, y, spots }) => {
    const members = spots.map((s) => s.unit);
    const lead = leadOf(members);
    return lead ? [{ x, y, units: members, lead }] : [];
  });
}

export function pickClusterAtScreen(units: readonly UnitView[], camera: CameraState, width: number, height: number, sx: number, sy: number): UnitCluster | null {
  const reach = Math.max(22, pinRadius(camera.zoom) + 4);
  const ranked = clusterUnits(units, camera, width, height)
    .map((c) => ({ c, d: Math.hypot(c.x - sx, c.y - sy) }))
    .filter((e) => e.d <= reach)
    .sort((a, b) => a.d - b.d);
  return ranked[0]?.c ?? null;
}
