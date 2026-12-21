/**
 * Baked H3 Earth chunk loader reading `world-data/baked/<sector>/` JSON chunks via
 * Cloudflare R2 (`WORLD_BUCKET`) or injected JSON objects, converting baked cell records
 * into `@revirra/kernel` `HexCell`s with deterministic nearest-neighbor hex links.
 */

import {
  BASE_MATERIALS,
  POI_TYPES,
  type HexCell,
  type HexPoi,
  type MaterialRecord,
  type PoiType,
} from "@revirra/kernel";
import type { JsonRecord, R2BucketLike } from "../cf-types.ts";
import { isRecord, parseJson, readNumber, readString } from "../util.ts";

export interface BakedManifest {
  sector_id: string;
  pack_id: string;
  chunk_count: number;
  chunks: { file: string; parent_h3: string; bytes: number }[];
}

const VALID_POIS: ReadonlySet<string> = new Set(POI_TYPES);

function parsePoiType(raw: unknown): PoiType | null {
  if (typeof raw === "string" && VALID_POIS.has(raw)) {
    for (const candidate of POI_TYPES) {
      if (candidate === raw) {
        return candidate;
      }
    }
  }
  return null;
}

function decodeBakedPoi(raw: unknown): HexPoi | null {
  if (!isRecord(raw)) {
    return null;
  }
  const type = parsePoiType(raw["type"]);
  if (!type) {
    return null;
  }
  const poi: HexPoi = { type };
  if (type === "bio_vault") {
    poi.intactCryoCore = raw["intact_cryo_core"] !== false;
    poi.bioSamplesRemaining = readNumber(raw, "bio_samples_remaining") ?? 3;
  }
  const precisionParts = readNumber(raw, "precision_parts_cache");
  if (precisionParts !== undefined) {
    poi.precisionPartsCache = precisionParts;
  }
  const blackBoxId = readString(raw, "black_box_id");
  if (blackBoxId) {
    poi.blackBoxId = blackBoxId;
  }
  return poi;
}

function decodeResources(raw: unknown): MaterialRecord {
  const out: MaterialRecord = {};
  if (!isRecord(raw)) {
    return out;
  }
  for (const mat of BASE_MATERIALS) {
    const val = readNumber(raw, mat);
    if (val !== undefined && val > 0) {
      out[mat] = val;
    }
  }
  return out;
}

function decodeRevivalMetrics(raw: unknown) {
  const revival = isRecord(raw) ? raw : {};
  return {
    soilHealth: readNumber(revival, "soil_health") ?? 0,
    biomass: readNumber(revival, "biomass") ?? 0,
    airPurity: readNumber(revival, "air_purity") ?? 0.5,
  };
}

export function decodeBakedCell(raw: JsonRecord): HexCell | null {
  const h3Index = readString(raw, "h3_index");
  const lat = readNumber(raw, "lat");
  const lon = readNumber(raw, "lon");
  const elevationM = readNumber(raw, "elevation_m");
  const biome = readString(raw, "biome");
  if (!h3Index || lat === undefined || lon === undefined || elevationM === undefined || !biome) {
    return null;
  }
  return {
    h3Index,
    lat,
    lon,
    elevationM,
    biome,
    isWater: raw["is_water"] === true,
    fordableRuin: raw["fordable_ruin"] === true,
    fordFloodedUntilEpochMin: 0,
    neighbors: [],
    sunlightIndex: readNumber(raw, "sunlight_index") ?? 0.65,
    windIndex: readNumber(raw, "wind_index") ?? 0.5,
    geothermalIndex: readNumber(raw, "geothermal_index") ?? 0,
    waterAvailability: readNumber(raw, "water_availability") ?? 0,
    urbanRuinDensity: readNumber(raw, "urban_ruin_density") ?? 0,
    poi: decodeBakedPoi(raw["poi"]),
    resources: decodeResources(raw["resources"]),
    groundItems: {},
    revivalMetrics: decodeRevivalMetrics(raw["revival_metrics"]),
    tailingsLoad: 0,
    busBufferKwh: 0,
    occupiedByUnitId: null,
    isGreenHex: false,
    discoveredBy: null,
    discoveredAtEpochMin: null,
  };
}

/** Links each cell to up to 6 nearest spatial neighbors so `navigate` and `survey` work cleanly on loaded chunks. */
export function wireCellNeighbors(cells: readonly HexCell[]): HexCell[] {
  return cells.map((cell) => {
    const scored = cells
      .filter((other) => other.h3Index !== cell.h3Index)
      .map((other) => {
        const dLat = other.lat - cell.lat;
        const dLon = other.lon - cell.lon;
        return { h3: other.h3Index, distSq: dLat * dLat + dLon * dLon };
      })
      .sort((a, b) => a.distSq - b.distSq)
      .slice(0, 6)
      .map((entry) => entry.h3);
    return { ...cell, neighbors: scored };
  });
}

export function parseBakedChunkJson(rawText: string): HexCell[] {
  const parsed = parseJson(rawText);
  if (!isRecord(parsed) || !Array.isArray(parsed["cells"])) {
    return [];
  }
  const cells: HexCell[] = [];
  for (const item of parsed["cells"]) {
    if (!isRecord(item)) {
      continue;
    }
    const decoded = decodeBakedCell(item);
    if (decoded) {
      cells.push(decoded);
    }
  }
  return cells;
}

export function parseBakedManifest(rawText: string): BakedManifest | null {
  const parsed = parseJson(rawText);
  if (!isRecord(parsed) || !Array.isArray(parsed["chunks"])) {
    return null;
  }
  const sectorId = readString(parsed, "sector_id");
  const packId = readString(parsed, "pack_id");
  if (!sectorId || !packId) {
    return null;
  }
  const chunks: { file: string; parent_h3: string; bytes: number }[] = [];
  for (const entry of parsed["chunks"]) {
    if (!isRecord(entry)) {
      continue;
    }
    const file = readString(entry, "file");
    const parentH3 = readString(entry, "parent_h3");
    const bytes = readNumber(entry, "bytes");
    if (file && parentH3 && bytes !== undefined) {
      chunks.push({ file, parent_h3: parentH3, bytes });
    }
  }
  return { sector_id: sectorId, pack_id: packId, chunk_count: chunks.length, chunks };
}

export function bakedChunkR2Key(sectorId: string, file: string): string {
  return `baked/${sectorId}/${file}`;
}

/** Loads a baked sector chunk from R2 (`WORLD_BUCKET`), returning decoded `HexCell[]`. */
export async function loadBakedChunkFromR2(
  bucket: R2BucketLike,
  sectorId: string,
  file: string,
): Promise<HexCell[]> {
  const obj = await bucket.get(bakedChunkR2Key(sectorId, file));
  if (!obj) {
    return [];
  }
  return parseBakedChunkJson(await obj.text());
}

/** Loads a bounded subset of cells from R2 baked chunks (manifest-driven) with wired neighbor graph. */
export async function loadSectorCellsFromR2(
  bucket: R2BucketLike,
  sectorId: string,
  maxCells = 60,
): Promise<HexCell[]> {
  const manifestObj = await bucket.get(bakedChunkR2Key(sectorId, "manifest.json"));
  if (!manifestObj) {
    return [];
  }
  const manifest = parseBakedManifest(await manifestObj.text());
  if (!manifest) {
    return [];
  }
  const collected: HexCell[] = [];
  for (const chunk of manifest.chunks) {
    if (collected.length >= maxCells) {
      break;
    }
    const chunkCells = await loadBakedChunkFromR2(bucket, sectorId, chunk.file);
    for (const cell of chunkCells) {
      collected.push(cell);
      if (collected.length >= maxCells) {
        break;
      }
    }
  }
  return wireCellNeighbors(collected);
}
