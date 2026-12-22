/** Names the place in the middle of the view, as finely as the view allows. */

import { localSolarMinute } from "@revirra/kernel";
import type { Camera } from "./camera.js";
import type { LatLon } from "./geo.js";
import { type Names, nearestSettlement } from "./place-names.js";

export interface Heading {
  readonly region: string | null;
  readonly place: string | null;
}

export const REGION_DIST_KM = 2600;
const OCEAN_KM = 450;

const ANTARCTIC_LAT = -61;

/** Far from every settlement: ice, wild land or water, or not known yet. */
function emptyRegion(camera: Camera, isLand: boolean | undefined): string {
  if (isLand === false) return "Open ocean";
  if (camera.lat < (isLand ? ANTARCTIC_LAT : -74)) return "Antarctica";
  return "Far from any settlement";
}

export function headingFor(names: Names, camera: Camera, isLand?: boolean): Heading {
  if (camera.distKm > 7000) return { region: null, place: null };
  const near = nearestSettlement(names, camera);
  if (!near || near.km > OCEAN_KM) return { region: names.settlements.length > 0 ? emptyRegion(camera, isLand) : null, place: null };
  return { region: near.place.region, place: camera.distKm < 900 ? near.place.name : null };
}

const COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"] as const;

/** Such as `43 km NE of Lima, South America`. */
export function describePoint(names: Names, at: LatLon): string {
  const near = nearestSettlement(names, at);
  if (!near) return names.settlements.length > 0 ? "far from any settlement" : "this spot";
  if (near.km < 8) return `${near.place.name}, ${near.place.region}`;
  const east = (at.lon - near.place.lon) * Math.cos((at.lat * Math.PI) / 180);
  const way = COMPASS[(Math.round(Math.atan2(east, at.lat - near.place.lat) / (Math.PI / 4)) + 8) % 8] ?? "N";
  return `${String(Math.round(near.km))} km ${way} of ${near.place.name}, ${near.place.region}`;
}

/** A round length for the scale bar that fits into `maxPx`. */
export function scaleBar(kmPerPx: number, maxPx: number): { readonly label: string; readonly px: number } {
  const room = kmPerPx * maxPx;
  const power = 10 ** Math.floor(Math.log10(room));
  const km = ([5, 2, 1].find((n) => n * power <= room) ?? 1) * power;
  return { label: km >= 1 ? `${km.toLocaleString("en-US")} km` : `${String(Math.round(km * 1000))} m`, px: Math.round(km / kmPerPx) };
}

/** World time runs on the clock of the zero meridian and did not start at midnight. */
const START_MIN = localSolarMinute(0, 0);

/** Days since the first landing, the first being day 1. A day ends at midnight, world time. */
export function dayNumber(epochMin: number): number {
  return Math.floor((START_MIN + epochMin) / 1440) + 1;
}

/** World time, such as `14:05`. */
export function clockAt(epochMin: number): string {
  const minute = Math.floor(localSolarMinute(epochMin, 0));
  return `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
}
