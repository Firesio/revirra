/** R2 static snapshot publisher (`bootstrap.json`, `highlights.json`, `chronicle.json`) with CDN Cache-Control. */

import type { JsonRecord, R2BucketLike } from "../cf-types.ts";

export const SNAPSHOT_CACHE_CONTROL = "public, max-age=15, stale-while-revalidate=60";

export function snapshotKey(sectorId: string, file: "bootstrap.json" | "highlights.json" | "chronicle.json"): string {
  return `snapshots/${sectorId}/${file}`;
}

export async function publishWebSnapshots(
  bucket: R2BucketLike,
  sectorId: string,
  snapshots: { bootstrap: JsonRecord; highlights: JsonRecord; chronicle: JsonRecord },
): Promise<void> {
  const meta = { httpMetadata: { contentType: "application/json; charset=utf-8", cacheControl: SNAPSHOT_CACHE_CONTROL } };
  await Promise.all([
    bucket.put(snapshotKey(sectorId, "bootstrap.json"), JSON.stringify(snapshots.bootstrap), meta),
    bucket.put(snapshotKey(sectorId, "highlights.json"), JSON.stringify(snapshots.highlights), meta),
    bucket.put(snapshotKey(sectorId, "chronicle.json"), JSON.stringify(snapshots.chronicle), meta),
  ]);
}
