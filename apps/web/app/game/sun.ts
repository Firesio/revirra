/** Where the sun stands, from the kernel's own calendar, so the picture and the world agree. */

import { localSolarMinute, solarElevationDeg, subsolarPoint } from "@revirra/kernel";
import { clockAt } from "./heading.js";
import { dot, type LatLon, type LocalFrame, unitVector, type Vec3 } from "./geo.js";

/** Towards the sun, in the axes of `frame`. */
export function sunInFrame(epochMin: number, frame: LocalFrame): Vec3 {
  const sun = unitVector(subsolarPoint(epochMin));
  return [dot(sun, frame.east), dot(sun, frame.north), dot(sun, frame.up)];
}

export type DayPart = "Night" | "Dawn" | "Day" | "Dusk";

export function dayPartAt(epochMin: number, at: LatLon): DayPart {
  const high = solarElevationDeg(epochMin, at);
  if (high > 6) return "Day";
  if (high < -6) return "Night";
  return localSolarMinute(epochMin, at.lon) < 720 ? "Dawn" : "Dusk";
}

/** Local solar time, such as `14:05`. */
export function solarClock(epochMin: number, lon: number): string {
  return clockAt(epochMin + lon * 4);
}
