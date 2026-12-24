/** What the map shows on top of the ground, and where each thing is at this very moment. */

import { alongPath, clamp, distanceKm, type LatLon } from "./geo.js";
import type { Names } from "./place-names.js";
import { driftedFront } from "./fronts.js";
import type { FrontView, ReachView, UnitView, WorldView } from "./types.js";
import type { GroundMap } from "./world-state.js";

export type Selection =
  | { readonly kind: "none" }
  | { readonly kind: "unit"; readonly unitId: string }
  | { readonly kind: "ground"; readonly at: LatLon }
  /** `at` is the middle of the cell it stands in. */
  | { readonly kind: "structure"; readonly structureId: string; readonly at: LatLon };

export interface MapScene {
  readonly world: WorldView;
  /** When `world` arrived, on the page clock. */
  readonly receivedAtMs: number;
  readonly ground: GroundMap;
  readonly names: Names;
  readonly ownedIds: readonly string[];
  readonly selection: Selection;
  /** The ground the opened building works on. */
  readonly reaches: readonly ReachView[];
  /** A place the viewer is choosing or has just pinged. */
  readonly marker: LatLon | null;
  /** A panel lies over the right side. */
  readonly hasPanel: boolean;
  readonly showBubbles: boolean;
  readonly showTerritory: boolean;
  /** Signs on all deposits, not only on those that matter right now. */
  readonly showDeposits: boolean;
  readonly showFlags: boolean;
  readonly showCells: boolean;
  readonly reducedMotion: boolean;
  readonly textScale: number;
}

export function openedBuilding({ selection }: Pick<MapScene, "selection">): string | null {
  return selection.kind === "structure" ? selection.structureId : null;
}

/** World minutes per real minute. */
const TIME_SCALE = 12;
/** One step of the world. Past it the next update decides, or the world is asleep. */
const STEP_MIN = 3;

/** World time now, running on smoothly between two updates. */
export function worldMinute(scene: Pick<MapScene, "world" | "receivedAtMs">, nowMs: number): number {
  return scene.world.epochMin + clamp(((nowMs - scene.receivedAtMs) / 60_000) * TIME_SCALE, 0, STEP_MIN);
}

/** The weather at this moment: what drifts has moved on since the last update. */
export function frontsNow(scene: Pick<MapScene, "world" | "receivedAtMs">, nowMs: number): FrontView[] {
  const minutes = worldMinute(scene, nowMs) - scene.world.epochMin;
  return scene.world.fronts.map((front) => driftedFront(front, minutes));
}

export interface UnitSpot extends LatLon {
  readonly altitudeKm: number;
}

const APEX_SHARE = 0.22;

/** Where a pod is on its arc: `share` 0 at launch, 1 at touchdown. */
export function podSpot(from: LatLon, to: LatLon, share: number): UnitSpot {
  const apex = clamp(distanceKm(from, to) * APEX_SHARE, 40, 1200);
  return { ...alongPath(from, to, share), altitudeKm: apex * 4 * share * (1 - share) };
}

export function unitSpot(unit: UnitView, scene: Pick<MapScene, "world" | "receivedAtMs">, nowMs: number): UnitSpot {
  const minute = worldMinute(scene, nowMs);
  if (unit.transit) {
    const { from, to, launchedAtEpochMin: start, landsAtEpochMin: end } = unit.transit;
    return podSpot(from, to, clamp((minute - start) / Math.max(1, end - start), 0, 1));
  }
  const task = unit.taskProgress;
  if (task?.tool !== "navigate" || !task.leg) return { lat: unit.lat, lon: unit.lon, altitudeKm: 0 };
  const left = task.remainingMin - (minute - scene.world.epochMin);
  return { ...alongPath(unit, task.leg, clamp(1 - left / task.totalMin, 0, 1)), altitudeKm: 0 };
}
