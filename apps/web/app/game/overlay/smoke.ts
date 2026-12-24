/** Acid smoke from burners, drawn where the wind carries it: over somebody's ground, often not the owner's. */

import { project, type View } from "../camera.js";
import { cellKmAt, type LatLon, RAD } from "../geo.js";
import { type MapScene, openedBuilding } from "../scene.js";
import type { GroundView } from "../types.js";
import { BUILDING_PLACES, buildingsInOrder, MIDDLE } from "./cell-layout.js";
import { type Frame, glow } from "./marks.js";

const PUFFS = 9;
const DRIFT_MS = 9000;
const SMOKE = "163, 178, 92";
const KM_PER_DEG = 111.2;

/** The middle of the next cell in that direction. */
export function downwindOf(at: LatLon, towardDeg: number): LatLon {
  const km = cellKmAt(at) * 1.2; const a = towardDeg * RAD;
  return { lat: at.lat + (Math.cos(a) * km) / KM_PER_DEG, lon: at.lon + (Math.sin(a) * km) / KM_PER_DEG / Math.max(0.05, Math.cos(at.lat * RAD)) };
}

export function drawSmoke(frame: Frame, view: View, scene: MapScene, cells: readonly GroundView[], isClose: boolean): void {
  for (const cell of cells) {
    buildingsInOrder(cell.structures, openedBuilding(scene)).forEach((st, i) => {
      if (st.smokeDeg === undefined) return;
      const from = project(view, cell); const to = project(view, downwindOf(cell, st.smokeDeg));
      if (!from.visible || !to.visible) return;
      const width = cellKmAt(cell) * from.pxPerKm;
      const place = isClose ? BUILDING_PLACES[width >= 120 ? i : -1] ?? MIDDLE : { x: 0, y: 0 };
      const x = from.x + place.x * width; const y = from.y + (place.y - (isClose ? 0.21 : 0)) * width;
      for (let p = 0; p < PUFFS; p += 1) {
        const share = frame.still ? (p + 0.5) / PUFFS : (frame.timeMs / DRIFT_MS + p / PUFFS) % 1;
        const sway = Math.sin(p * 2.4 + share * 5) * 0.05 * width;
        glow(frame.ctx, x + (to.x - x) * share, y + (to.y - y) * share + sway - share * (1 - share) * 0.2 * width, (0.05 + 0.2 * share) * width, SMOKE, 0.5 * Math.min(1, share * 8) * (1 - share));
      }
    });
  }
}
