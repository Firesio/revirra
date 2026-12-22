/** Real H3 cells of the Earth. Every cell id an agent or a viewer sees is a valid H3 index. */

import { bearingDegrees, type GroundSite } from "@revirra/kernel";
import { isRecord, readNumber } from "../util.ts";
import { cellToLatLng, cellToParent, getResolution, greatCircleDistance, gridDisk, isValidCell, latLngToCell } from "h3-js";

/** About 5.2 km² per cell, 2.4 km from one centre to the next. */
const CELL_RES = 7;
/** Weather is drawn per region of this size, and the map asks for charted ground by it. */
const REGION_RES = 3;

export interface LatLon {
  readonly lat: number;
  readonly lon: number;
}

/** A `{lat, lon}` sent by a client, or `null` when it is no point on the Earth. */
export function readGeoPoint(raw: unknown): LatLon | null {
  const lat = isRecord(raw) ? readNumber(raw, "lat") : undefined;
  const lon = isRecord(raw) ? readNumber(raw, "lon") : undefined;
  return lat === undefined || lon === undefined || Math.abs(lat) > 90 || Math.abs(lon) > 180 ? null : { lat, lon };
}

export const cellAt = ({ lat, lon }: LatLon): string => latLngToCell(lat, lon, CELL_RES);

export function isGroundCell(h3Index: string): boolean {
  return isValidCell(h3Index) && getResolution(h3Index) === CELL_RES;
}

export function cellCentre(h3Index: string): LatLon {
  const [lat, lon] = cellToLatLng(h3Index);
  return { lat: Number(lat.toFixed(5)), lon: Number(lon.toFixed(5)) };
}

export const regionOf = (h3Index: string): string => cellToParent(h3Index, REGION_RES);

export const cellsWithin = (h3Index: string, rings: number): string[] => gridDisk(h3Index, rings);

export function siteOf(h3Index: string): GroundSite {
  return { h3Index, ...cellCentre(h3Index), neighbors: gridDisk(h3Index, 1).filter((n) => n !== h3Index), regionH3: regionOf(h3Index) };
}

export function distanceKm(a: LatLon, b: LatLon): number {
  return greatCircleDistance([a.lat, a.lon], [b.lat, b.lon], "km");
}

/** The point reached from `from` after `km` on a bearing (0 is north, 90 is east). */
export function pointAway(from: LatLon, km: number, bearingDeg: number): LatLon {
  const rad = Math.PI / 180;
  const arc = km / 6371;
  const lat1 = from.lat * rad;
  const lat2 = Math.asin(Math.sin(lat1) * Math.cos(arc) + Math.cos(lat1) * Math.sin(arc) * Math.cos(bearingDeg * rad));
  const dLon = Math.atan2(Math.sin(bearingDeg * rad) * Math.sin(arc) * Math.cos(lat1), Math.cos(arc) - Math.sin(lat1) * Math.sin(lat2));
  return { lat: lat2 / rad, lon: ((from.lon + dLon / rad + 540) % 360) - 180 };
}

/** Cells under the straight way between two cells, sampled finely enough to miss none by more than a ring. */
export function cellsBetween(from: string, to: string): string[] {
  const a = cellCentre(from);
  const b = cellCentre(to);
  const km = distanceKm(a, b);
  const bearing = bearingDegrees(a.lat, a.lon, b.lat, b.lon);
  const steps = Math.ceil(km / 1.5);
  return [...new Set([from, ...Array.from({ length: steps }, (_, i) => cellAt(pointAway(a, (km * (i + 1)) / steps, bearing))), to])];
}
