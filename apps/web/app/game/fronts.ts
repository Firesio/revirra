/** Weather fronts as the map sees them. */

import { distanceKm, type LatLon, RAD, wrapLon } from "./geo.js";
import type { FrontView, WeatherKind } from "./types.js";

export interface StormPatch extends LatLon {
  readonly radiusKm: number;
  /** 0 dust, 1 rain, 2 haze, 3 acid fog. */
  readonly kind: 0 | 1 | 2 | 3;
  readonly strength: number;
}

const KIND = { acid_dust_front: 0, acid_monsoon: 1, thermal_inversion: 2, acid_fog: 3 } as const;
const KM_PER_DEG = 111.2;

type SkyFront = FrontView & { readonly kind: keyof typeof KIND };

/** Where a drifting front is this many world minutes after the update that told of it. */
export function driftedFront(front: FrontView, minutes: number): FrontView {
  const { towardDeg, kmPerHour, lat, lon } = front;
  if (towardDeg === undefined || kmPerHour === undefined) return front;
  const km = (kmPerHour * minutes) / 60;
  const east = (km * Math.sin(towardDeg * RAD)) / (KM_PER_DEG * Math.max(0.05, Math.cos(lat * RAD)));
  return { ...front, lat: lat + (km * Math.cos(towardDeg * RAD)) / KM_PER_DEG, lon: wrapLon(lon + east) };
}

/** Falling debris and collapsing ground are events, not weather: nothing in the air to paint. */
function isStorm(front: FrontView): front is SkyFront {
  return front.kind in KIND;
}

/** Fronts nearest to the camera first; one that is only on its way shows faintly. */
export function stormPatches(fronts: readonly FrontView[], camera: LatLon): StormPatch[] {
  return fronts
    .filter(isStorm)
    .map((f): StormPatch => ({ lat: f.lat, lon: f.lon, radiusKm: f.radiusKm, kind: KIND[f.kind], strength: f.isActive ? 1 : 0.4 }))
    .sort((a, b) => distanceKm(a, camera) - distanceKm(b, camera));
}

function isOver(front: FrontView, at: LatLon): boolean {
  return front.isActive && distanceKm(front, at) < front.radiusKm;
}

export function weatherOver(fronts: readonly FrontView[], at: LatLon): WeatherKind {
  return fronts.filter(isStorm).find((f) => isOver(f, at))?.kind ?? "clear";
}

/** What the heading warns about: the weather, or else whatever else is going on overhead. */
export function warningOver(fronts: readonly FrontView[], at: LatLon): FrontView["kind"] {
  const weather = weatherOver(fronts, at);
  return weather === "clear" ? fronts.find((f) => isOver(f, at))?.kind ?? "clear" : weather;
}
