/**
 * First-boot world construction from the baked sector pack in R2 (`baked/<sector>/*`).
 * Starts with no chassis: sponsors deploy them.
 */

import type { HexCell } from "@revirra/kernel";
import type { R2BucketLike } from "../cf-types.ts";
import { bakedChunkR2Key, loadBakedChunkFromR2, parseBakedManifest, wireCellNeighbors } from "./chunk-loader.ts";
import { SectorKernel } from "./kernel-adapter.ts";

export const GENESIS_SEED = 2427;
export const GENESIS_LANDING_H3 = "8821626657fffff";
/** Manifest chunks loaded at genesis (the SF Bay landing corridor window). */
const GENESIS_CHUNK_COUNT = 4;

/** The baked grid can place two cells in one slot; keep one, preferring the cell with a POI. */
export function dedupeGridSlots(cells: readonly HexCell[]): HexCell[] {
  const maxLat = Math.max(...cells.map((c) => c.lat));
  const minLon = Math.min(...cells.map((c) => c.lon));
  const bySlot = new Map<string, HexCell>();
  for (const cell of cells) {
    const slot = `${String(Math.round((maxLat - cell.lat) / 0.0144))},${String(Math.round((cell.lon - minLon) / 0.03645))}`;
    const existing = bySlot.get(slot);
    if (!existing || (!existing.poi && cell.poi)) bySlot.set(slot, cell);
  }
  return [...bySlot.values()];
}

export async function createGenesisKernel(bucket: R2BucketLike, sectorId: string, nowMs: number): Promise<SectorKernel | null> {
  const manifestObj = await bucket.get(bakedChunkR2Key(sectorId, "manifest.json"));
  const manifest = manifestObj ? parseBakedManifest(await manifestObj.text()) : null;
  if (!manifest) return null;
  const cells: HexCell[] = [];
  for (const chunk of manifest.chunks.slice(0, GENESIS_CHUNK_COUNT)) {
    const loaded = await loadBakedChunkFromR2(bucket, sectorId, chunk.file);
    if (loaded.length === 0) return null;
    cells.push(...loaded);
  }
  if (!cells.some((c) => c.h3Index === GENESIS_LANDING_H3)) return null;
  return new SectorKernel({
    sectorId,
    seed: GENESIS_SEED,
    cells: wireCellNeighbors(dedupeGridSlots(cells)),
    landingCorridorH3: GENESIS_LANDING_H3,
    startRealTimeMs: nowMs,
  });
}
