/**
 * Baked terrain of the real Earth, one tile per 5 by 5 degrees. The same bytes feed the
 * simulation and the map, so what a chassis drives over is what a viewer sees. A tile that
 * does not exist is open ocean. Rows run north to south, columns west to east.
 */

import { LAND_TILE_ROWS } from "./land-tiles";

export const TILE_DEG = 5;
export const ELEVATION_SIZE = 101;
export const CLIMATE_SIZE = 26;
export const MASK_SIZE = 500;
const MAGIC = 0x31545652;
const ELEVATION_AT = 4;
const ARIDITY_AT = ELEVATION_AT + ELEVATION_SIZE * ELEVATION_SIZE * 2;
const GEOTHERMAL_AT = ARIDITY_AT + CLIMATE_SIZE * CLIMATE_SIZE;
const MASK_AT = GEOTHERMAL_AT + CLIMATE_SIZE * CLIMATE_SIZE;
export const TILE_BYTES = MASK_AT + MASK_SIZE * MASK_SIZE;

/** Bits of the surface mask, one byte per 0.01 degree. */
export const SURFACE = { land: 1, lake: 2, urban: 4, river: 8 } as const;

export interface TerrainTile {
  /** South-west corner in degrees. */
  readonly south: number;
  readonly west: number;
  readonly bytes: DataView;
}

export interface GroundSample {
  readonly elevationM: number;
  readonly isLand: boolean;
  readonly isLake: boolean;
  readonly isRiver: boolean;
  /** Share of built-up ground within about 1.5 km, 0..1. */
  readonly urbanShare: number;
  /** 0 is rainforest, 1 is the driest desert. */
  readonly aridity: number;
  readonly geothermal: number;
}

export const OPEN_OCEAN: GroundSample = {
  elevationM: -3000,
  isLand: false,
  isLake: false,
  isRiver: false,
  urbanShare: 0,
  aridity: 0.3,
  geothermal: 0,
};

function wrapLon(lon: number): number {
  return ((((lon + 180) % 360) + 360) % 360) - 180;
}

/** `n15e105` for the tile whose south-west corner is 15 N, 105 E. */
export function terrainTileId(lat: number, lon: number): string {
  const south = Math.min(90 - TILE_DEG, Math.floor(lat / TILE_DEG) * TILE_DEG);
  const west = Math.floor(wrapLon(lon) / TILE_DEG) * TILE_DEG;
  const part = (value: number, plus: string, minus: string, width: number) =>
    `${value < 0 ? minus : plus}${String(Math.abs(value)).padStart(width, "0")}`;
  return `${part(south, "n", "s", 2)}${part(west, "e", "w", 3)}`;
}

/** False where a tile would be nothing but open sea, for which there is no file. */
export function hasTerrainTile(lat: number, lon: number): boolean {
  const row = LAND_TILE_ROWS[Math.max(0, Math.min(180 / TILE_DEG - 1, Math.floor((lat + 90) / TILE_DEG)))] ?? "";
  const col = Math.floor((wrapLon(lon) + 180) / TILE_DEG);
  const digit = parseInt(row.charAt(col >> 2), 16);
  return ((digit >> (3 - (col & 3))) & 1) === 1;
}

export function decodeTerrainTile(id: string, buffer: ArrayBuffer): TerrainTile | null {
  const match = /^([ns])(\d{2})([ew])(\d{3})$/.exec(id);
  if (!match || buffer.byteLength !== TILE_BYTES) {
    return null;
  }
  const bytes = new DataView(buffer);
  if (bytes.getUint32(0, true) !== MAGIC) {
    return null;
  }
  return {
    south: Number(match[2]) * (match[1] === "s" ? -1 : 1),
    west: Number(match[4]) * (match[3] === "w" ? -1 : 1),
    bytes,
  };
}

/** The raw grids of a tile, for drawing it as a picture. They share memory with the tile. */
export interface TerrainLayers {
  readonly elevation: Int16Array;
  readonly aridity: Uint8Array;
  readonly geothermal: Uint8Array;
  readonly mask: Uint8Array;
}

export function terrainLayers({ bytes }: TerrainTile): TerrainLayers {
  const { buffer, byteOffset: at } = bytes;
  return {
    elevation: new Int16Array(buffer, at + ELEVATION_AT, ELEVATION_SIZE * ELEVATION_SIZE),
    aridity: new Uint8Array(buffer, at + ARIDITY_AT, CLIMATE_SIZE * CLIMATE_SIZE),
    geothermal: new Uint8Array(buffer, at + GEOTHERMAL_AT, CLIMATE_SIZE * CLIMATE_SIZE),
    mask: new Uint8Array(buffer, at + MASK_AT, MASK_SIZE * MASK_SIZE),
  };
}

/** Reads a grid whose first and last samples lie on the tile edges. */
function bilinear(size: number, row: number, col: number, read: (index: number) => number): number {
  const r0 = Math.min(size - 2, Math.floor(row));
  const c0 = Math.min(size - 2, Math.floor(col));
  const fr = row - r0;
  const fc = col - c0;
  const at = (r: number, c: number) => read(r * size + c);
  const north = at(r0, c0) * (1 - fc) + at(r0, c0 + 1) * fc;
  const south = at(r0 + 1, c0) * (1 - fc) + at(r0 + 1, c0 + 1) * fc;
  return north * (1 - fr) + south * fr;
}

const URBAN_REACH = 1;

function urbanShare(tile: TerrainTile, row: number, col: number): number {
  let built = 0;
  let seen = 0;
  for (let r = Math.max(0, row - URBAN_REACH); r <= Math.min(MASK_SIZE - 1, row + URBAN_REACH); r += 1) {
    for (let c = Math.max(0, col - URBAN_REACH); c <= Math.min(MASK_SIZE - 1, col + URBAN_REACH); c += 1) {
      seen += 1;
      if ((tile.bytes.getUint8(MASK_AT + r * MASK_SIZE + c) & SURFACE.urban) !== 0) built += 1;
    }
  }
  return built / seen;
}

/** Height alone, for asking many places at once. */
export function elevationAt(tile: TerrainTile, lat: number, lon: number): number {
  const down = Math.max(0, Math.min(1, (tile.south + TILE_DEG - lat) / TILE_DEG));
  const across = Math.max(0, Math.min(1, (wrapLon(lon) - tile.west) / TILE_DEG));
  const last = ELEVATION_SIZE - 1;
  return Math.round(bilinear(ELEVATION_SIZE, down * last, across * last, (i) => tile.bytes.getInt16(ELEVATION_AT + i * 2, true)));
}

export function sampleTerrain(tile: TerrainTile, lat: number, lon: number): GroundSample {
  const down = Math.max(0, Math.min(1, (tile.south + TILE_DEG - lat) / TILE_DEG));
  const across = Math.max(0, Math.min(1, (wrapLon(lon) - tile.west) / TILE_DEG));
  const grid = (size: number, read: (index: number) => number) =>
    bilinear(size, down * (size - 1), across * (size - 1), read);
  const row = Math.min(MASK_SIZE - 1, Math.floor(down * MASK_SIZE));
  const col = Math.min(MASK_SIZE - 1, Math.floor(across * MASK_SIZE));
  const mask = tile.bytes.getUint8(MASK_AT + row * MASK_SIZE + col);
  return {
    elevationM: elevationAt(tile, lat, lon),
    isLand: (mask & SURFACE.land) !== 0,
    isLake: (mask & SURFACE.lake) !== 0,
    isRiver: (mask & SURFACE.river) !== 0,
    urbanShare: urbanShare(tile, row, col),
    aridity: grid(CLIMATE_SIZE, (i) => tile.bytes.getUint8(ARIDITY_AT + i)) / 255,
    geothermal: grid(CLIMATE_SIZE, (i) => tile.bytes.getUint8(GEOTHERMAL_AT + i)) / 255,
  };
}
