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

/** Fronts nearest to the camera first; one that is only on its way shows faintly. */
export function stormPatches(fronts: readonly FrontView[], camera: LatLon): StormPatch[] {
  return fronts
    .flatMap((f) => (f.kind === "clear" || f.kind === "orbital_debris_reentry" ? [] : [{ lat: f.lat, lon: f.lon, radiusKm: f.radiusKm, kind: KIND[f.kind], strength: f.isActive ? 1 : 0.4 }]))
    .sort((a, b) => distanceKm(a, camera) - distanceKm(b, camera));
}

export function weatherOver(fronts: readonly FrontView[], at: LatLon): WeatherKind {
  const over = fronts.find((f) => f.isActive && f.kind !== "orbital_debris_reentry" && distanceKm(f, at) < f.radiusKm);
  return over && over.kind !== "orbital_debris_reentry" ? over.kind : "clear";
}
