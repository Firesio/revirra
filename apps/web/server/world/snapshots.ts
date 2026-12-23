/** The public world snapshot in R2 and the cache rules shared by everything under `/cdn/`. */

import type { WorldView } from "@revirra/contract";

export const WORLD_SNAPSHOT_KEY = "snapshots/world.json";
const CACHE_CONTROL = "public, max-age=15, stale-while-revalidate=30";
const CONTENT_TYPE = "application/json; charset=utf-8";

export function publicJson(body: string): Response {
  return new Response(body, { headers: { "content-type": CONTENT_TYPE, "cache-control": CACHE_CONTROL } });
}

/** A cacheable "nothing here": asking again for an id that names nothing does not reach the world. */
export function publicMiss(): Response {
  return new Response(JSON.stringify({ error: "not_found" }), { status: 404, headers: { "content-type": CONTENT_TYPE, "cache-control": "public, max-age=60" } });
}

export async function publishWorldSnapshot(bucket: R2Bucket, snapshot: WorldView): Promise<void> {
  await bucket.put(WORLD_SNAPSHOT_KEY, JSON.stringify(snapshot), { httpMetadata: { contentType: CONTENT_TYPE, cacheControl: CACHE_CONTROL } });
}
