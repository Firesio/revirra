/** Keeps the world on the page: a snapshot, the live changes on top, and ground by region. */

import { distanceKm, type LatLon } from "./geo.js";
import type { GroundView, RegionView, UnitView, WorldDiff, WorldView } from "./types.js";

export const EMPTY_WORLD: WorldView = {
  epochMin: 0, subtick: -1, habitableKm2: 0, livingCells: 0,
  compacts: [], nodeMilestones: [], globalFeed: [], plateTally: { inscribed: 0, copies: 0, editedCopies: 0, crossNodeCopies: 0 },
  units: [], wrecks: [], fronts: [], regions: [], supplyDrop: null, ticker: [], highlights: [],
  chronicle: { dayNumber: 1, headline: "", summaryParagraph: "", nodeStandings: [] },
  recap: { buildsCompleted: [], refusals: [] },
};

function mergeUnits(known: readonly UnitView[], diff: WorldDiff): readonly UnitView[] {
  if (!diff.units && !diff.unitIds) return known;
  const byId = new Map(known.map((u) => [u.unitId, u]));
  for (const u of diff.units ?? []) byId.set(u.unitId, u);
  return diff.unitIds ? diff.unitIds.flatMap((id) => byId.get(id) ?? []) : [...byId.values()];
}

export function applyDiff(world: WorldView, diff: WorldDiff): WorldView {
  if (diff.subtick < world.subtick) return world;
  const { highlights } = diff;
  const fresh = new Set(highlights?.map((h) => h.id));
  return {
    ...world, epochMin: diff.epochMin, subtick: diff.subtick, units: mergeUnits(world.units, diff),
    wrecks: diff.wrecks ?? world.wrecks, fronts: diff.fronts ?? world.fronts, ticker: diff.ticker ?? world.ticker,
    supplyDrop: diff.supplyDrop === undefined ? world.supplyDrop : diff.supplyDrop,
    highlights: highlights ? [...highlights, ...world.highlights.filter((h) => !fresh.has(h.id))].slice(0, 20) : world.highlights,
  };
}

export type GroundMap = ReadonlyMap<string, GroundView>;

export function mergeGround(known: GroundMap, cells: readonly GroundView[] | undefined): GroundMap {
  if (!cells || cells.length === 0) return known;
  const next = new Map(known);
  for (const c of cells) next.set(c.h3Index, c);
  return next;
}

/** A region reaches about this far from the point it is listed at. */
const REGION_KM = 130;
const MAX_REGIONS = 6;

/** Regions with charted ground near the middle of the view that have not been asked for yet. */
export function regionsToLoad(regions: readonly RegionView[], centre: LatLon, viewKm: number, asked: ReadonlySet<string>): string[] {
  return regions
    .filter((r) => r.chartedCells > 0 && !asked.has(r.id))
    .map((r) => ({ id: r.id, km: distanceKm(r, centre) }))
    .filter((r) => r.km < REGION_KM + viewKm / 2)
    .sort((a, b) => a.km - b.km)
    .slice(0, MAX_REGIONS)
    .map((r) => r.id);
}

/** Half the way to the next cell: closer than this a point belongs to a charted cell. */
const CELL_REACH_KM = 1.45;

export function groundAt(ground: GroundMap, at: LatLon): GroundView | undefined {
  let best: GroundView | undefined; let bestKm = CELL_REACH_KM;
  for (const cell of ground.values()) {
    if (Math.abs(cell.lat - at.lat) > 0.02) continue;
    const km = distanceKm(cell, at);
    if (km < bestKm) { best = cell; bestKm = km; }
  }
  return best;
}
