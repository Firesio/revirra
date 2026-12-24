/**
 * Keeps the ground around every chassis and structure in the simulation. A cell comes from
 * the terrain tiles plus whatever was saved about it; ground nobody is near is let go again.
 */

import { MAX_DRIVE_KM, buildGroundCell, pickRecordedPlace, type AgentUnit, type HexCell, type WorldState } from "@revirra/kernel";
import { cellCentre, cellsBetween, cellsWithin, distanceKm, isGroundCell, siteOf } from "./earth-grid.ts";
import type { TerrainTiles } from "./terrain-tiles.ts";
import type { WorldStore } from "./world-store.ts";

const UNIT_RINGS = 4;
const STRUCTURE_RINGS = 3;
const ROUTE_RINGS = 3;
/** Ground stays loaded this long after it was last needed. */
const KEEP_MS = 10 * 60_000;
/** How far from where it fell the route log of a recorder reaches, in rings of cells. */
const ROUTE_LOG_RINGS = 18;

/** Ground that changes by itself keeps being simulated even with nobody there. */
export function isAlive(cell: HexCell): boolean {
  return cell.tailingsLoad > 0 || cell.revivalMetrics.biomass > 0;
}

export function isDrivable(from: string, to: string): boolean {
  return distanceKm(cellCentre(from), cellCentre(to)) <= MAX_DRIVE_KM;
}

/** Everything a drive between two cells may have to go around. */
export function routeCells(from: string, to: string): string[] {
  if (!isGroundCell(from) || !isGroundCell(to) || !isDrivable(from, to)) return [];
  return cellsBetween(from, to).flatMap((h3) => cellsWithin(h3, ROUTE_RINGS));
}

function aroundUnit(unit: AgentUnit): string[] {
  if (unit.lifecycleState === "DESTROYED") return [unit.h3Index];
  const cells = cellsWithin(unit.h3Index, UNIT_RINGS);
  if (unit.transit) cells.push(...cellsWithin(unit.transit.toH3, UNIT_RINGS));
  let from = unit.h3Index;
  for (const { input } of unit.taskQueue) {
    if (input.tool !== "navigate" && input.tool !== "lift") continue;
    // The target itself is always read, so that an order out of reach is answered instead of waiting.
    cells.push(...(input.tool === "lift" ? cellsWithin(input.targetH3, UNIT_RINGS) : [input.targetH3, ...routeCells(from, input.targetH3)]));
    from = input.targetH3;
  }
  return cells;
}

function neededCells(state: WorldState): Set<string> {
  const needed = new Set<string>();
  for (const unit of Object.values(state.agents)) for (const h3 of aroundUnit(unit)) needed.add(h3);
  for (const s of Object.values(state.structures)) for (const h3 of cellsWithin(s.h3Index, STRUCTURE_RINGS)) needed.add(h3);
  if (state.supplyDrop) needed.add(state.supplyDrop.h3Index);
  for (const cell of Object.values(state.cells)) if (isAlive(cell)) needed.add(cell.h3Index);
  return needed;
}

export class GroundLoader {
  private readonly tiles: TerrainTiles;
  private readonly store: WorldStore;
  private readonly neededAtMs = new Map<string, number>();

  constructor(tiles: TerrainTiles, store: WorldStore) {
    this.tiles = tiles;
    this.store = store;
  }

  /** Loads the ground every chassis stands on, plus `extra`, into the state returned by `read`. */
  async cover(read: () => WorldState, extra: readonly string[], nowMs: number): Promise<void> {
    const needed = neededCells(read());
    for (const h3 of extra) needed.add(h3);
    for (const h3 of needed) this.neededAtMs.set(h3, nowMs);
    const missing = [...needed].filter((h3) => !read().cells[h3]);
    if (missing.length > 0) {
      const cells = await this.build(read().seed, missing);
      // Read again: another request may have stepped the world while the tiles were loading.
      const state = read();
      for (const cell of cells) state.cells[cell.h3Index] ??= cell;
    }
    await this.readRouteLogs(read);
    this.release(read(), nowMs);
  }

  /** A recorder names a real place that lies too far away to be loaded, so it is looked up here, once. */
  private async readRouteLogs(read: () => WorldState): Promise<void> {
    const unread = Object.values(read().cells).filter((c) => c.poi?.type === "black_box" && c.poi.recordedPlace === undefined);
    for (const { h3Index } of unread) {
      const around = await this.build(read().seed, cellsWithin(h3Index, ROUTE_LOG_RINGS));
      const box = read().cells[h3Index];
      if (box?.poi) box.poi.recordedPlace = pickRecordedPlace(box, around);
    }
  }

  /** Ground for the public map: loaded cells as they are, the rest built without keeping it. */
  async read(state: WorldState, cells: readonly string[]): Promise<HexCell[]> {
    const loaded = cells.flatMap((h3) => state.cells[h3] ?? []);
    return [...loaded, ...(await this.build(state.seed, cells.filter((h3) => !state.cells[h3])))];
  }

  private async build(seed: number, cells: readonly string[]): Promise<HexCell[]> {
    const sites = cells.map(siteOf);
    const [ground, relief] = await Promise.all([this.tiles.sample(sites), this.tiles.relief(sites)]);
    const saved = this.store.readGround(cells);
    return sites.flatMap((site, i) => {
      const sample = ground[i];
      return sample ? [{ ...buildGroundCell(seed, site, sample, relief[i] ?? 0), ...saved.get(site.h3Index) }] : [];
    });
  }

  private release(state: WorldState, nowMs: number): void {
    for (const h3 of Object.keys(state.cells)) {
      if (nowMs - (this.neededAtMs.get(h3) ?? 0) <= KEEP_MS) continue;
      delete state.cells[h3];
      this.neededAtMs.delete(h3);
    }
  }
}
