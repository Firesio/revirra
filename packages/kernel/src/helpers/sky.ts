/** Sun and wind as they really differ from place to place: pure functions of position and time. */

import { clamp } from "./state-utils";
import type { WorldState } from "../types/index";

const DEG = Math.PI / 180;
/** Epoch minute 0 is 2427-04-12 08:00 UTC, the 102nd day of the year. */
const EPOCH_START_UTC_MIN = 8 * 60;
const EPOCH_START_DAY_OF_YEAR = 102;
const AXIAL_TILT_DEG = 23.44;
const DAYS_PER_YEAR = 365.2425;

export interface GeoPoint {
  readonly lat: number;
  readonly lon: number;
}

export interface WindReading {
  /** Compass bearing the air moves towards. */
  readonly towardDeg: number;
  readonly speedMs: number;
}

/** Minutes since local solar midnight, 0..1440. */
export function localSolarMinute(epochMin: number, lon: number): number {
  const minute = (EPOCH_START_UTC_MIN + epochMin + lon * 4) % 1440;
  return (minute + 1440) % 1440;
}

/** Where on Earth the sun stands straight overhead. */
export function subsolarPoint(epochMin: number): GeoPoint {
  const day = EPOCH_START_DAY_OF_YEAR + (EPOCH_START_UTC_MIN + epochMin) / 1440;
  const lat = -AXIAL_TILT_DEG * Math.cos((2 * Math.PI * (day + 10)) / DAYS_PER_YEAR);
  return { lat, lon: 180 - localSolarMinute(epochMin, 0) / 4 };
}

export function solarElevationDeg(epochMin: number, at: GeoPoint): number {
  const declination = subsolarPoint(epochMin).lat * DEG;
  const hourAngle = (localSolarMinute(epochMin, at.lon) / 4 - 180) * DEG;
  const lat = at.lat * DEG;
  const sine = Math.sin(lat) * Math.sin(declination) + Math.cos(lat) * Math.cos(declination) * Math.cos(hourAngle);
  return Math.asin(clamp(sine, -1, 1)) / DEG;
}

/** How high the sun gets at this latitude today: below 0 it does not rise at all. */
export function noonElevationDeg(epochMin: number, lat: number): number {
  return 90 - Math.abs(lat - subsolarPoint(epochMin).lat);
}

/** Share of overhead sunlight reaching flat ground at some moment: 0 at night. */
export function daylightWhen(epochMin: number, at: GeoPoint): number {
  return Math.max(0, Math.sin(solarElevationDeg(epochMin, at) * DEG));
}

/** The same now. */
export function daylightAt(state: WorldState, at: GeoPoint): number {
  return daylightWhen(state.clock.epochMin, at);
}

/** The same share averaged over the 24 hours from now. */
export function meanDaylightAt(epochMin: number, at: GeoPoint): number {
  let sum = 0;
  for (let hour = 0; hour < 24; hour++) sum += daylightWhen(epochMin + hour * 60, at);
  return sum / 24;
}

/** What an instrument on this ground reads: a hollow is still while it blows on the crest. */
export function windSpeedOn(state: WorldState, cell: GeoPoint & { readonly windIndex: number }): number {
  return windAt(state, cell).speedMs * (0.5 + cell.windIndex);
}

/** Trade winds and westerlies by latitude, with weather systems passing over them. */
export function windAt(state: WorldState, at: GeoPoint): WindReading {
  const hours = state.clock.epochMin / 60;
  const phase = (state.seed % 997) / 997 * 2 * Math.PI;
  const lat = at.lat * DEG;
  const lon = at.lon * DEG;
  const eddyEast = Math.sin(hours / 19 + lon * 7 + lat * 5 + phase) + 0.6 * Math.sin(hours / 7 - lon * 13 + phase * 2);
  const eddyNorth = Math.sin(hours / 23 - lon * 6 + lat * 9 + phase * 3) + 0.6 * Math.sin(hours / 9 + lat * 17 + phase);
  const east = -6 * Math.cos(3 * lat) + 3 * eddyEast;
  const north = -2.5 * Math.sin(6 * lat) + 3 * eddyNorth;
  const bearing = Math.atan2(east, north) / DEG;
  return { towardDeg: (bearing + 360) % 360, speedMs: clamp(Math.hypot(east, north), 0.5, 24) };
}
