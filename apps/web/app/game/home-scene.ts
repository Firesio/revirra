/** Where everything stands in the picture of a home. Nothing here is a map: it says what there is, not where. */

import { distanceKm, type LatLon } from "./geo.js";
import type { HomeBuildingView, UnitView } from "./types.js";

const MAX_BUILDINGS = 8;
const MAX_ROBOTS = 4;
/** Farther than this from every building, a robot is not at home. */
const AT_HOME_KM = 3;

/** Shares of the picture in percent; `x` is the middle. */
export interface Spot {
  readonly x: number;
  readonly bottom: number;
  readonly width: number;
}

export interface Placed<T> extends Spot {
  readonly item: T;
}

export type HomeTime = "then" | "now";

/** What stood there when the owner left, or what stands there now. */
function buildingsAt(buildings: readonly HomeBuildingView[], time: HomeTime): readonly HomeBuildingView[] {
  return buildings.filter((b) => (time === "then" ? !b.isNew : !b.isGone));
}

export function hasChanged(buildings: readonly HomeBuildingView[]): boolean {
  return buildings.some((b) => b.isNew || b.isGone);
}

/** What was built comes before the shells everybody lands with, and the news before the rest. */
function byInterest(a: HomeBuildingView, b: HomeBuildingView): number {
  const rank = (v: HomeBuildingView): number => (v.template === "pod_shell" ? 2 : v.isNew ? 0 : 1);
  return rank(a) - rank(b);
}

export interface Row<T> {
  readonly placed: readonly Placed<T>[];
  /** How many did not find room. */
  readonly more: number;
}

function inRow<T>(items: readonly T[], from: number, to: number, spotOf: (i: number) => Omit<Spot, "x">): readonly Placed<T>[] {
  return items.map((item, i) => ({ item, x: from + ((i + 0.5) / items.length) * (to - from), ...spotOf(i) }));
}

/** The back row. Places follow the building, not its rank, so that nothing jumps when time is switched. */
export function placeBuildings(all: readonly HomeBuildingView[], time: HomeTime): Row<HomeBuildingView> {
  const kept = [...all].sort(byInterest).slice(0, MAX_BUILDINGS);
  const width = Math.min(19, Math.max(12, 100 / (kept.length + 1)));
  const placed = inRow(all.filter((b) => kept.includes(b)), 2, 98, (i) => ({ bottom: i % 2 === 0 ? 34 : 23, width }));
  const there = buildingsAt(all, time);
  return { placed: placed.filter((p) => there.includes(p.item)), more: there.filter((b) => !kept.includes(b)).length };
}

/** The front row. */
export function placeRobots(units: readonly UnitView[]): Row<UnitView> {
  const placed = inRow(units.slice(0, MAX_ROBOTS), 12, 88, (i) => ({ bottom: i % 2 === 0 ? 7 : 4, width: 11 }));
  return { placed, more: Math.max(0, units.length - MAX_ROBOTS) };
}

/** How far from home a robot is; nothing while it is there. */
export function kmFromHome(unit: LatLon, buildings: readonly HomeBuildingView[]): number | undefined {
  const standing = buildings.filter((b) => !b.isGone);
  if (standing.length === 0) return undefined;
  const km = Math.min(...standing.map((b) => distanceKm(unit, b)));
  return km > AT_HOME_KM ? Math.round(km) : undefined;
}
