import type { H3Index, HexCell, WorldState } from "../types/index";
import { isFordFlooded } from "./state-utils";

const DEG_TO_RAD = Math.PI / 180;
const EARTH_RADIUS_KM = 6371;
export const KM_PER_DEG = 111.2;
/** Half the width of a cell, taken as round. */
export const CELL_RADIUS_KM = 1.28;

/** The drive computer plans a route over at most this distance in a straight line. */
export const MAX_DRIVE_KM = 60;

export function haversineKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const dLat = (lat2 - lat1) * DEG_TO_RAD;
  const dLon = (lon2 - lon1) * DEG_TO_RAD;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1 * DEG_TO_RAD) *
      Math.cos(lat2 * DEG_TO_RAD) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return 2 * EARTH_RADIUS_KM * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** A place this many kilometres away along a compass bearing. */
export function placeAlong(from: { readonly lat: number; readonly lon: number }, bearingDeg: number, km: number): { lat: number; lon: number } {
  const lat = Math.max(-89, Math.min(89, from.lat + (km * Math.cos(bearingDeg * DEG_TO_RAD)) / KM_PER_DEG));
  const lon = from.lon + (km * Math.sin(bearingDeg * DEG_TO_RAD)) / (KM_PER_DEG * Math.max(0.05, Math.cos(from.lat * DEG_TO_RAD)));
  return { lat, lon: ((lon + 540) % 360) - 180 };
}

export function bearingDegrees(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const phi1 = lat1 * DEG_TO_RAD;
  const phi2 = lat2 * DEG_TO_RAD;
  const dLon = (lon2 - lon1) * DEG_TO_RAD;
  const y = Math.sin(dLon) * Math.cos(phi2);
  const x =
    Math.cos(phi1) * Math.sin(phi2) -
    Math.sin(phi1) * Math.cos(phi2) * Math.cos(dLon);
  const deg = (Math.atan2(y, x) * 180) / Math.PI;
  return (deg + 360) % 360;
}

export function angularDifferenceDeg(a: number, b: number): number {
  const diff = Math.abs(((a - b) % 360 + 540) % 360 - 180);
  return diff;
}

export function computeWindAlignmentMultiplier(
  fromCell: HexCell,
  toCell: HexCell,
  windBlowingToDeg: number,
  downwindMultiplier: number,
): number {
  const bearing = bearingDegrees(
    fromCell.lat,
    fromCell.lon,
    toCell.lat,
    toCell.lon,
  );
  const diff = angularDifferenceDeg(bearing, windBlowingToDeg);
  if (diff <= 60) {
    return downwindMultiplier;
  }
  if (diff <= 120) {
    return 1.0;
  }
  return 0.35;
}

export function collectHexRing(
  state: WorldState,
  originH3: H3Index,
  radius: number,
): H3Index[] {
  const visited = new Set<H3Index>([originH3]);
  let frontier: H3Index[] = [originH3];
  for (let step = 0; step < radius; step += 1) {
    const next: H3Index[] = [];
    for (const h3 of frontier) {
      const cell = state.cells[h3];
      if (!cell) {
        continue;
      }
      for (const nb of cell.neighbors) {
        if (!visited.has(nb) && state.cells[nb]) {
          visited.add(nb);
          next.push(nb);
        }
      }
    }
    frontier = next;
  }
  return Array.from(visited);
}

function isDrivable(state: WorldState, cell: HexCell, unitId: string | undefined): boolean {
  const obstructed = cell.occupiedByUnitId !== null && cell.occupiedByUnitId !== unitId;
  return (!cell.isWater || cell.fordableRuin) && !isFordFlooded(state, cell) && !obstructed;
}

/** Shortest run of cells from `from` to `to` over ground drivable right now; empty when unreachable. */
export function findHexPath(state: WorldState, from: H3Index, to: H3Index, unitId?: string): H3Index[] {
  const cameFrom = new Map<H3Index, H3Index>([[from, from]]);
  const frontier: H3Index[] = [from];
  for (let i = 0; i < frontier.length && !cameFrom.has(to); i += 1) {
    const current = frontier[i];
    for (const nb of current ? (state.cells[current]?.neighbors ?? []) : []) {
      const cell = state.cells[nb];
      if (current && cell && !cameFrom.has(nb) && isDrivable(state, cell, unitId)) {
        cameFrom.set(nb, current);
        frontier.push(nb);
      }
    }
  }
  const path: H3Index[] = [];
  for (let step = to; step !== from; ) {
    const previous = cameFrom.get(step);
    if (previous === undefined) return [];
    path.unshift(step);
    step = previous;
  }
  return path;
}

export function findDownhillNeighbors(
  state: WorldState,
  cell: HexCell,
): HexCell[] {
  const downhill: HexCell[] = [];
  for (const nbH3 of cell.neighbors) {
    const nb = state.cells[nbH3];
    if (nb && nb.elevationM < cell.elevationM) {
      downhill.push(nb);
    }
  }
  return downhill;
}

export function findContiguousGreenClusters(
  state: WorldState,
  minBiomass: number,
): H3Index[][] {
  const visited = new Set<H3Index>();
  const clusters: H3Index[][] = [];
  for (const cell of Object.values(state.cells)) {
    if (
      visited.has(cell.h3Index) ||
      !cell.isGreenHex ||
      cell.revivalMetrics.biomass < minBiomass
    ) {
      continue;
    }
    const cluster = bfsGreenCluster(state, cell.h3Index, minBiomass, visited);
    clusters.push(cluster);
  }
  return clusters;
}

function bfsGreenCluster(
  state: WorldState,
  startH3: H3Index,
  minBiomass: number,
  visited: Set<H3Index>,
): H3Index[] {
  const queue: H3Index[] = [startH3];
  visited.add(startH3);
  const members: H3Index[] = [];
  while (queue.length > 0) {
    const cur = queue.shift();
    if (!cur) {
      continue;
    }
    members.push(cur);
    const cell = state.cells[cur];
    if (!cell) {
      continue;
    }
    for (const nbH3 of cell.neighbors) {
      const nb = state.cells[nbH3];
      if (
        nb &&
        !visited.has(nbH3) &&
        nb.isGreenHex &&
        nb.revivalMetrics.biomass >= minBiomass
      ) {
        visited.add(nbH3);
        queue.push(nbH3);
      }
    }
  }
  return members;
}

export function formatCompassDirection(deg: number): string {
  const dirs = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"] as const;
  const idx = Math.round(((deg % 360) + 360) % 360 / 22.5) % 16;
  return dirs[idx] ?? "N";
}

export function formatWgs84(lat: number, lon: number): string {
  const latDir = lat >= 0 ? "N" : "S";
  const lonDir = lon >= 0 ? "E" : "W";
  return `${Math.abs(lat).toFixed(4)}°${latDir}, ${Math.abs(lon).toFixed(4)}°${lonDir}`;
}
