/** The public world snapshot in R2 and the cache rules shared by everything under `/cdn/`. */

import type { JsonRecord, R2BucketLike } from "../cf-types.ts";

export const WORLD_SNAPSHOT_KEY = "snapshots/world.json";
const CACHE_CONTROL = "public, max-age=15, stale-while-revalidate=30";
const CONTENT_TYPE = "application/json; charset=utf-8";

export function publicJson(body: string): Response {
  return new Response(body, { headers: { "content-type": CONTENT_TYPE, "cache-control": CACHE_CONTROL } });
}

export async function publishWorldSnapshot(bucket: R2BucketLike, snapshot: JsonRecord): Promise<void> {
  await bucket.put(WORLD_SNAPSHOT_KEY, JSON.stringify(snapshot), { httpMetadata: { contentType: CONTENT_TYPE, cacheControl: CACHE_CONTROL } });
}
