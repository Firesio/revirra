/** Weather fronts as the map sees them. */

import { distanceKm, type LatLon } from "./geo.js";
import type { FrontView, WeatherKind } from "./types.js";

export interface StormPatch extends LatLon {
  readonly radiusKm: number;
  /** 0 dust, 1 rain, 2 haze. */
  readonly kind: 0 | 1 | 2;
  readonly strength: number;
}

const KIND = { acid_dust_front: 0, acid_monsoon: 1, thermal_inversion: 2 } as const;

type SkyFront = FrontView & { readonly kind: keyof typeof KIND };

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
