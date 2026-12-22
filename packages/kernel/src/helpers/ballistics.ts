/** Flight physics of the orbital lift pods. */

const EARTH_RADIUS_KM = 6371;
const EARTH_MU_KM3_S2 = 398_600.4418;

/** Minutes an unpowered pod needs over `distanceKm` of ground on the least-energy arc between the two points. */
export function ballisticFlightMin(distanceKm: number): number {
  const angle = Math.min(Math.PI, Math.max(0, distanceKm) / EARTH_RADIUS_KM);
  const chord = 2 * EARTH_RADIUS_KM * Math.sin(angle / 2);
  const s = EARTH_RADIUS_KM + chord / 2;
  const beta = 2 * Math.asin(Math.sqrt((s - chord) / s));
  const seconds = Math.sqrt(s ** 3 / (8 * EARTH_MU_KM3_S2)) * (Math.PI - beta + Math.sin(beta));
  return seconds / 60;
}
