/** R2 static snapshot publisher (`bootstrap.json`, `highlights.json`, `chronicle.json`) with CDN Cache-Control. */

import type { R2BucketLike } from "../cf-types.ts";
import type { SectorWorldSnapshot } from "./kernel-port.ts";

export const SNAPSHOT_CACHE_CONTROL = "public, max-age=15, stale-while-revalidate=60";

export function snapshotKey(sectorId: string, file: "bootstrap.json" | "highlights.json" | "chronicle.json"): string {
  return `snapshots/${sectorId}/${file}`;
}

export async function publishBootstrapSnapshot(bucket: R2BucketLike, world: SectorWorldSnapshot): Promise<string> {
  const key = snapshotKey(world.sector_id, "bootstrap.json");
  const payload = {
    sector_id: world.sector_id,
    mode: world.mode,
    subtick: world.subtick,
    epoch_iso: world.epoch_iso,
    explored_hex_count: world.cells.size,
    revived_hex_count: Array.from(world.cells.values()).filter((c) => c.revived).length,
    units: Array.from(world.units.values()).map((u) => ({
      unit_id: u.unit_id,
      callsign: u.callsign,
      lifecycle: u.lifecycle,
      h3_index: u.h3_index,
      battery_pct: u.battery_pct,
      hull_pct: u.hull_pct,
    })),
  };
  await bucket.put(key, JSON.stringify(payload), {
    httpMetadata: { contentType: "application/json; charset=utf-8", cacheControl: SNAPSHOT_CACHE_CONTROL },
  });
  return key;
}

export async function publishHighlightsSnapshot(
  bucket: R2BucketLike,
  sectorId: string,
  highlights: readonly unknown[],
): Promise<string> {
  const key = snapshotKey(sectorId, "highlights.json");
  await bucket.put(key, JSON.stringify({ sector_id: sectorId, highlights }), {
    httpMetadata: { contentType: "application/json; charset=utf-8", cacheControl: SNAPSHOT_CACHE_CONTROL },
  });
  return key;
}

export async function publishChronicleSnapshot(
  bucket: R2BucketLike,
  sectorId: string,
  chronicle: Record<string, unknown>,
): Promise<string> {
  const key = snapshotKey(sectorId, "chronicle.json");
  await bucket.put(key, JSON.stringify({ sector_id: sectorId, ...chronicle }), {
    httpMetadata: { contentType: "application/json; charset=utf-8", cacheControl: SNAPSHOT_CACHE_CONTROL },
  });
  return key;
}

export async function publishWebSnapshots(
  bucket: R2BucketLike,
  sectorId: string,
  snapshots: { bootstrap: Record<string, unknown>; highlights: Record<string, unknown>; chronicle: Record<string, unknown> },
): Promise<void> {
  const meta = { httpMetadata: { contentType: "application/json; charset=utf-8", cacheControl: SNAPSHOT_CACHE_CONTROL } };
  await Promise.all([
    bucket.put(snapshotKey(sectorId, "bootstrap.json"), JSON.stringify(snapshots.bootstrap), meta),
    bucket.put(snapshotKey(sectorId, "highlights.json"), JSON.stringify(snapshots.highlights), meta),
    bucket.put(snapshotKey(sectorId, "chronicle.json"), JSON.stringify(snapshots.chronicle), meta),
  ]);
}
