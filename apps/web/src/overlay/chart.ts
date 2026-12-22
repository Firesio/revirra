/**
 * Paints surveyed and living ground into a small square picture around the camera. The Earth
 * shader reads it: red clears the haze, green brings the land back to life.
 */

import type { Canvas2DSink } from "../canvas-port.js";
import { distanceKm, type LatLon, RAD, wrapLon } from "../geo.js";
import type { GroundView } from "../types.js";
import type { GroundMap } from "../world-state.js";

export const CHART_PX = 512;
/** Farther away a cell is smaller than a pixel and the haze is gone. */
export const CHART_DIST_KM = 1100;

export interface ChartPlace {
  readonly centre: LatLon;
  readonly halfKm: number;
}

export const chartHalfKm = (distKm: number): number => Math.max(30, distKm * 1.5);

/** Whether the picture still covers what the camera sees at a fitting size. */
export function isChartStale(chart: ChartPlace | null, camera: LatLon & { readonly distKm: number }): boolean {
  if (!chart) return true;
  const wanted = chartHalfKm(camera.distKm);
  return wanted / chart.halfKm > 1.35 || wanted / chart.halfKm < 0.6 || distanceKm(chart.centre, camera) > chart.halfKm * 0.22;
}

export function paintChart(ctx: Canvas2DSink, place: ChartPlace, ground: GroundMap): void {
  const scale = CHART_PX / 2 / place.halfKm;
  const cosLat = Math.cos(place.centre.lat * RAD);
  const paint = (cell: GroundView, color: string, km: number): void => {
    const x = CHART_PX / 2 + wrapLon(cell.lon - place.centre.lon) * cosLat * 111.2 * scale;
    const y = CHART_PX / 2 - (cell.lat - place.centre.lat) * 111.2 * scale;
    if (x < -20 || y < -20 || x > CHART_PX + 20 || y > CHART_PX + 20) return;
    const r = Math.max(1.2, km * scale);
    ctx.setRadialGradientFill(x, y, r * 0.55, x, y, r, [{ offset: 0, color: `rgba(${color}, 1)` }, { offset: 1, color: `rgba(${color}, 0)` }]);
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  };
  ctx.setFill("#000"); ctx.fillRect(0, 0, CHART_PX, CHART_PX);
  for (const cell of ground.values()) paint(cell, "255, 0, 0", 2.3);
  for (const cell of ground.values()) if (cell.living) paint(cell, "255, 255, 0", 1.9);
}
