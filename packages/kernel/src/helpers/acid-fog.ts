/** Where a bank of acid fog is and where it is going. A bank keeps one course and one speed from its first hour to its last. */

import type { AcidFog, CatalogueData, HexCell, WorldState } from "../types/index";
import { CELL_RADIUS_KM, KM_PER_DEG, haversineKm } from "./hex-math";

const RAD = Math.PI / 180;

interface Place {
  readonly lat: number;
  readonly lon: number;
}

/** A place on the ground: how high it stands over the land around decides whether a bank reaches it. */
type Ground = Pick<HexCell, "lat" | "lon" | "reliefM">;

/** Vapour is heavy: it lies on the low ground, thickest at the bottom, and ground above its top looks down on it. */
export function fogDensity(fog: AcidFog, reliefM: number): number {
  return Math.max(0, Math.min(1, 1 - reliefM / fog.depthM));
}

/** The bank whose vapour stands over this ground now. */
export function fogOver(state: WorldState, at: Ground | undefined): AcidFog | undefined {
  return at && state.acidFogs.find((fog) => fogDensity(fog, at.reliefM) > 0 && kmToFogEdge(fog, at) <= 0);
}

export interface FogPassage {
  /** Hours until the edge arrives; 0 while it is overhead. */
  readonly inHours: number;
  /** Hours from the arrival, or from now, until the ground is clear. */
  readonly lastsHours: number;
}

/** Where a place lies as seen from another: along a course through it, and to the side of that course. */
function offCourse(fog: Place & Pick<AcidFog, "towardDeg">, at: Place): { readonly ahead: number; readonly across: number } {
  const north = (at.lat - fog.lat) * KM_PER_DEG;
  const east = (((at.lon - fog.lon + 540) % 360) - 180) * KM_PER_DEG * Math.cos(at.lat * RAD);
  const dirNorth = Math.cos(fog.towardDeg * RAD);
  const dirEast = Math.sin(fog.towardDeg * RAD);
  return { ahead: east * dirEast + north * dirNorth, across: Math.abs(east * dirNorth - north * dirEast) };
}

/** When the bank will stand over a place if it holds its course; null when it passes by. */
export function fogPassage(state: WorldState, fog: AcidFog, at: Place): FogPassage | null {
  const { ahead, across } = offCourse(fog, at);
  if (across >= fog.radiusKm) return null;
  const half = Math.sqrt(fog.radiusKm ** 2 - across ** 2);
  const endsIn = (fog.endsAtEpochMin - state.clock.epochMin) / 60;
  const arrives = Math.max(0, (ahead - half) / fog.kmPerHour);
  const clears = Math.min(endsIn, (ahead + half) / fog.kmPerHour);
  return clears <= arrives ? null : { inHours: arrives, lastsHours: clears - arrives };
}

/** How near the middle of the bank still comes to a place on the rest of its way. */
export function kmToFogCourse(state: WorldState, fog: AcidFog, at: Place): number {
  const left = (fog.kmPerHour * (fog.endsAtEpochMin - state.clock.epochMin)) / 60;
  const { ahead, across } = offCourse(fog, at);
  return Math.hypot(across, ahead - Math.max(0, Math.min(left, ahead)));
}

/** What stood in the way of the vapour on its course to a place. */
export interface Thinning {
  /** Share that the living cover it passed let through, and share that the fields of filter towers did. */
  readonly byCover: number;
  readonly byFields: number;
  /** The towers of those fields. */
  readonly towerIds: ReadonlySet<string>;
}

/**
 * The droplets come with the bank, so what they passed on their way here counts too: a belt of cover or a field upwind
 * shields what lies behind it. Behind a field the vapour closes in again from the sides after some kilometres.
 */
export function thinningAt(state: WorldState, at: Place, towardDeg: number, { fog, ground }: CatalogueData, exceptTowerId?: string): Thinning {
  let coverKm = 0;
  let taken = 0;
  const towerIds = new Set<string>();
  for (const cell of Object.values(state.cells)) {
    const { biomass } = cell.revivalMetrics;
    if (biomass <= 0 && !cell.filter) continue;
    const { ahead, across } = offCourse({ ...at, towardDeg }, cell);
    if (across >= CELL_RADIUS_KM || ahead < -fog.approachKm[1]) continue;
    const half = Math.sqrt(CELL_RADIUS_KM ** 2 - across ** 2);
    const passedKm = Math.min(0, ahead + half) - (ahead - half);
    if (passedKm <= 0) continue;
    coverKm += passedKm * biomass * (1 + ground.mixedKindBonus * Math.max(0, (cell.flora?.length ?? 1) - 1));
    if (!cell.filter || cell.filter.structureId === exceptTowerId) continue;
    taken += passedKm * cell.filter.perKm * Math.exp(Math.min(0, ahead + half) / fog.closesInKm);
    towerIds.add(cell.filter.structureId);
  }
  return { byCover: Math.exp(-ground.filterPerKm * coverKm), byFields: Math.exp(-taken), towerIds };
}

/** How much of its acid a bank still has over this ground, 0..1; 0 where no bank stands. High ground reaches into its thin top only. */
export function fogAcidAt(state: WorldState, at: Ground | undefined, catalogue: CatalogueData): number {
  const bank = fogOver(state, at);
  if (!bank || !at) return 0;
  const { byCover, byFields } = thinningAt(state, at, bank.towardDeg, catalogue);
  return fogDensity(bank, at.reliefM) * byCover * byFields;
}

/** What there is for one tower to take out: the acid over its cell as it would be without its own field. */
export function acidArrivingAt(state: WorldState, cell: HexCell, towerId: string, catalogue: CatalogueData): number {
  const bank = fogOver(state, cell);
  if (!bank) return 0;
  const { byCover, byFields } = thinningAt(state, cell, bank.towardDeg, catalogue, towerId);
  return fogDensity(bank, cell.reliefM) * byCover * byFields;
}

/** How far the edge of the bank is from a place; negative inside it. */
export function kmToFogEdge(fog: AcidFog, at: Place): number {
  return haversineKm(fog.lat, fog.lon, at.lat, at.lon) - fog.radiusKm;
}
