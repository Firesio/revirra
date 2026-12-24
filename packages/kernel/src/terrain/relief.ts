/**
 * How high a place stands over the land around it. Vapour, water and cold air lie by that, not by height above the
 * sea, so it is told apart from it. It follows from the terrain alone, for the simulation and for the map alike.
 */

import { placeAlong } from "../helpers/hex-math";

interface Place {
  readonly lat: number;
  readonly lon: number;
}

/** Two rings of places round the middle: what a bank of vapour a few kilometres wide lies on. */
const RINGS = [
  { km: 4.5, places: 6 },
  { km: 9, places: 10 },
] as const;

/** The places whose height says what counts as low ground at `at`. */
export function placesAround(at: Place): Place[] {
  return RINGS.flatMap(({ km, places }) => Array.from({ length: places }, (_, i) => placeAlong(at, (360 / places) * i, km)));
}

/** The sea lies at 0 however deep it is. */
const surfaceM = (elevationM: number): number => Math.max(0, elevationM);

/** Metres above the middling height of the places around; below 0 in a hollow. */
export function reliefOver(elevationM: number, around: readonly number[]): number {
  const own = surfaceM(elevationM);
  const heights = around.map(surfaceM).sort((a, b) => a - b);
  // Of an even number the two in the middle count alike, or every place on a slope would seem to lie low.
  const upper = heights[Math.floor(heights.length / 2)] ?? own;
  const lower = heights[Math.floor((heights.length - 1) / 2)] ?? own;
  // Plus 0, since rounding a hair below it gives -0.
  return Math.round(own - (lower + upper) / 2) + 0;
}
