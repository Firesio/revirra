/**
 * Terrain tiles near the camera sit side by side in two textures of 4 by 4 slots. A tile
 * always uses the slot given by its own position, so moving the camera only replaces the
 * tiles that fell off the far side.
 */

import { CLIMATE_SIZE, ELEVATION_SIZE, MASK_SIZE, SURFACE, TILE_DEG, hasTerrainTile, terrainLayers, terrainTileId, type TerrainLayers, type TerrainTile } from "@revirra/kernel";
import { unproject, type View } from "../camera.js";
import { type LatLon, RAD, wrapLon } from "../geo.js";

export const SLOTS = 4;
export const SURFACE_SLOT = 512;
export const SURFACE_BORDER = 6;
export const HEIGHT_SLOT = 128;
const HEIGHT_BORDER = 8;
/** Above this the globe pictures are sharp enough and no tile is loaded. */
export const TILE_DIST_KM = 1900;
const COLUMNS = 360 / TILE_DEG;
const ROWS = 180 / TILE_DEG;

/** Column from 180 W, row from the South Pole. */
export interface TilePos {
  readonly col: number;
  readonly row: number;
}

export const tileAt = ({ lat, lon }: LatLon): TilePos => ({
  col: Math.floor((wrapLon(lon) + 180) / TILE_DEG) % COLUMNS,
  row: Math.max(0, Math.min(ROWS - 1, Math.floor((lat + 90) / TILE_DEG))),
});

export const tileKey = ({ col, row }: TilePos): string => terrainTileId(row * TILE_DEG - 90 + 1, col * TILE_DEG - 180 + 1);
export const isLandTile = ({ col, row }: TilePos): boolean => hasTerrainTile(row * TILE_DEG - 90 + 1, col * TILE_DEG - 180 + 1);
export const slotOf = ({ col, row }: TilePos): number => (row % SLOTS) * SLOTS + (col % SLOTS);

const PROBES = [0.02, 0.25, 0.5, 0.75, 0.98];

/** Tiles on the screen, nearest to the middle first, never two for the same slot. */
export function wantedTiles(view: View): TilePos[] {
  if (view.camera.distKm > TILE_DIST_KM) return [];
  const centre = view.camera;
  const found = new Map<string, { pos: TilePos; far: number }>();
  for (const fy of PROBES) {
    for (const fx of PROBES) {
      const at = unproject(view, fx * view.width, fy * view.height);
      if (!at) continue;
      const pos = tileAt(at);
      const far = Math.hypot(at.lat - centre.lat, wrapLon(at.lon - centre.lon) * Math.cos(centre.lat * RAD));
      const known = found.get(tileKey(pos));
      if (!known || far < known.far) found.set(tileKey(pos), { pos, far });
    }
  }
  const taken = new Set<number>();
  return [...found.values()].sort((a, b) => a.far - b.far).flatMap(({ pos }) => {
    if (taken.has(slotOf(pos))) return [];
    taken.add(slotOf(pos));
    return [pos];
  });
}

/** `null` is open sea; `undefined` has not arrived yet. */
export type TileLookup = (pos: TilePos) => TerrainTile | null | undefined;

function writeSurface(out: Uint8Array, i: number, mask: number, geothermal: number): void {
  out[i] = (mask & SURFACE.land) !== 0 && (mask & SURFACE.lake) === 0 ? 0 : 255;
  out[i + 1] = (mask & SURFACE.river) !== 0 ? 255 : 0;
  out[i + 2] = (mask & SURFACE.urban) !== 0 ? 255 : 0;
  out[i + 3] = geothermal;
}

/** Coordinate inside the neighbour that a border texel belongs to. */
function reach(v: number): { step: -1 | 0 | 1; at: number } {
  if (v < 0) return { step: -1, at: v + MASK_SIZE };
  return v >= MASK_SIZE ? { step: 1, at: v - MASK_SIZE } : { step: 0, at: v };
}

/**
 * Water, rivers, ruins and hot ground of one tile, with a rim copied from its neighbours so
 * that coasts run on across the seam. RGBA, `SURFACE_SLOT` texels a side, north on top.
 */
export function buildSurface(pos: TilePos, lookup: TileLookup): Uint8Array {
  const out = new Uint8Array(SURFACE_SLOT * SURFACE_SLOT * 4);
  const near = new Map<number, TerrainLayers | null>();
  for (const dr of [-1, 0, 1]) {
    for (const dc of [-1, 0, 1]) {
      const tile = lookup({ col: (pos.col + dc + COLUMNS) % COLUMNS, row: pos.row - dr });
      if (tile !== undefined) near.set(dr * 3 + dc, tile ? terrainLayers(tile) : null);
    }
  }
  const own = near.get(0) ?? null;
  const last = MASK_SIZE - 1;
  for (let y = 0; y < SURFACE_SLOT; y += 1) {
    const r = reach(y - SURFACE_BORDER);
    for (let x = 0; x < SURFACE_SLOT; x += 1) {
      const c = reach(x - SURFACE_BORDER);
      const layers = near.get(r.step * 3 + c.step);
      const i = (y * SURFACE_SLOT + x) * 4;
      if (layers === undefined) {
        const row = Math.max(0, Math.min(last, y - SURFACE_BORDER)); const col = Math.max(0, Math.min(last, x - SURFACE_BORDER));
        writeSurface(out, i, own?.mask[row * MASK_SIZE + col] ?? 0, 0);
      } else {
        writeSurface(out, i, layers?.mask[r.at * MASK_SIZE + c.at] ?? 0, layers?.geothermal[Math.floor(r.at / 20) * CLIMATE_SIZE + Math.floor(c.at / 20)] ?? 0);
      }
    }
  }
  return out;
}

function climateAt(grid: Uint8Array, row: number, col: number): number {
  const r = Math.min(CLIMATE_SIZE - 2, row >> 2); const c = Math.min(CLIMATE_SIZE - 2, col >> 2);
  const fr = row / 4 - r; const fc = col / 4 - c;
  const at = (y: number, x: number): number => grid[y * CLIMATE_SIZE + x] ?? 0;
  return ((at(r, c) * (1 - fc) + at(r, c + 1) * fc) * (1 - fr) + (at(r + 1, c) * (1 - fc) + at(r + 1, c + 1) * fc) * fr) / 255;
}

/** Height in metres, its slope to the east and to the north in metres per kilometre, and dryness. */
export function buildHeights(pos: TilePos, tile: TerrainTile): Float32Array {
  const { elevation, aridity } = terrainLayers(tile);
  const out = new Float32Array(HEIGHT_SLOT * HEIGHT_SLOT * 4);
  const last = ELEVATION_SIZE - 1;
  const stepKm = (TILE_DEG / last) * 111.2;
  const at = (r: number, c: number): number => elevation[Math.max(0, Math.min(last, r)) * ELEVATION_SIZE + Math.max(0, Math.min(last, c))] ?? 0;
  for (let y = 0; y < HEIGHT_SLOT; y += 1) {
    const r = Math.max(0, Math.min(last, y - HEIGHT_BORDER));
    const cosLat = Math.max(0.1, Math.cos((pos.row * TILE_DEG - 90 + TILE_DEG * (1 - r / last)) * RAD));
    for (let x = 0; x < HEIGHT_SLOT; x += 1) {
      const c = Math.max(0, Math.min(last, x - HEIGHT_BORDER));
      const i = (y * HEIGHT_SLOT + x) * 4;
      out[i] = at(r, c);
      out[i + 1] = (at(r, c + 1) - at(r, c - 1)) / ((Math.min(last, c + 1) - Math.max(0, c - 1)) * stepKm * cosLat);
      out[i + 2] = (at(r - 1, c) - at(r + 1, c)) / ((Math.min(last, r + 1) - Math.max(0, r - 1)) * stepKm);
      out[i + 3] = climateAt(aridity, r, c);
    }
  }
  return out;
}
