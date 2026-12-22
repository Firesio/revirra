/**
 * Where a new chassis comes down: the point its Trust picked, or else within driving range
 * of somebody who is already on the surface, so that nobody starts alone on an empty planet.
 */

import { MAX_DRIVE_KM, bearingDegrees, formatCompassDirection, type AgentUnit, type WorldState } from "@revirra/kernel";
import type { JsonRecord } from "../cf-types.ts";
import { cellAt, cellsWithin, distanceKm, pointAway, readGeoPoint, siteOf, type LatLon } from "./earth-grid.ts";
import type { PlaceNames } from "./place-names.ts";
import type { TerrainTiles } from "./terrain-tiles.ts";

const OWN_KM = [6, 14] as const;
/** Close enough to be heard on regional radio, or after an hour's drive. */
const OTHERS_KM = [4, 10] as const;
const TRIES = 16;
/** A picked point at sea is moved to dry ground at most this many cells away. */
const SNAP_RINGS = 6;
const MAX_LANDING_LAT = 85;
/** The first Trust on an empty planet starts by one of the largest cities, where salvage is thick. */
const FIRST_LANDING_CITIES = 40;

export type LandingError = "invalid_landing" | "landing_at_sea";

export interface LandingContext {
  state: WorldState;
  nodeId: string;
  names: PlaceNames;
  tiles: TerrainTiles;
  /** A fresh number in 0..1 on every call. */
  random: () => number;
}

function readPoint(payload: JsonRecord): LatLon | null | "invalid" {
  const raw = payload["landing"];
  if (raw === undefined || raw === null) return null;
  const point = readGeoPoint(raw);
  return point && Math.abs(point.lat) <= MAX_LANDING_LAT ? point : "invalid";
}

async function firstDry(tiles: TerrainTiles, cells: readonly string[]): Promise<string | undefined> {
  const ground = await tiles.sample(cells.map(siteOf));
  return cells.find((_, i) => {
    const g = ground[i];
    return g !== undefined && g.isLand && !g.isLake && !g.isRiver;
  });
}

function pick<T>(items: readonly T[], random: () => number): T | undefined {
  return items[Math.floor(random() * items.length)];
}

function isOnSurface(unit: AgentUnit): boolean {
  return unit.lifecycleState !== "DESTROYED" && !unit.uplinkLost;
}

/** The point to land near and how far from it. */
function chooseAnchor(ctx: LandingContext): { at: LatLon; km: readonly [number, number] } | null {
  const units = Object.values(ctx.state.agents).filter(isOnSurface);
  const own = units.filter((u) => u.nodeId === ctx.nodeId);
  const unit = pick(own.length > 0 ? own : units, ctx.random);
  if (unit) return { at: siteOf(unit.h3Index), km: own.length > 0 ? OWN_KM : OTHERS_KM };
  const city = pick(ctx.names.settlements.slice(0, FIRST_LANDING_CITIES), ctx.random);
  return city ? { at: city, km: OWN_KM } : null;
}

async function landNearby(ctx: LandingContext): Promise<string | undefined> {
  const anchor = chooseAnchor(ctx);
  if (!anchor) return undefined;
  const [min, max] = anchor.km;
  const cells = Array.from({ length: TRIES }, () => cellAt(pointAway(anchor.at, min + ctx.random() * (max - min), ctx.random() * 360)));
  return (await firstDry(ctx.tiles, cells)) ?? firstDry(ctx.tiles, cellsWithin(cellAt(anchor.at), SNAP_RINGS));
}

export async function chooseLandingSite(ctx: LandingContext, payload: JsonRecord): Promise<{ h3: string } | { error: LandingError }> {
  const point = readPoint(payload);
  if (point === "invalid") return { error: "invalid_landing" };
  // `gridDisk` lists the centre first and then outwards, so the nearest dry cell wins.
  const h3 = point ? await firstDry(ctx.tiles, cellsWithin(cellAt(point), SNAP_RINGS)) : await landNearby(ctx);
  return h3 ? { h3 } : { error: "landing_at_sea" };
}

/** How far off the pod came down, and who is near enough to meet. */
export function describeLanding(state: WorldState, unitId: string, payload: JsonRecord): string {
  const unit = state.agents[unitId];
  if (!unit) return "";
  const here = siteOf(unit.h3Index);
  const aim = readPoint(payload);
  const nearest = Object.values(state.agents)
    .filter((a) => a.agentId !== unitId && !a.transit && isOnSurface(a))
    .map((a) => ({ callsign: a.callsign, at: siteOf(a.h3Index) }))
    .map((a) => ({ ...a, km: distanceKm(here, a.at) }))
    .reduce<{ callsign: string; at: LatLon; km: number } | null>((best, a) => (a.km <= MAX_DRIVE_KM && (!best || a.km < best.km) ? a : best), null);
  return [
    ...(aim && aim !== "invalid" ? [`${distanceKm(here, aim).toFixed(1)} km from the point you gave`] : []),
    nearest ? `nearest chassis: ${nearest.callsign}, ${nearest.km.toFixed(1)} km ${formatCompassDirection(bearingDegrees(here.lat, here.lon, nearest.at.lat, nearest.at.lon))}` : "no other chassis within one drive",
  ].join("; ");
}
