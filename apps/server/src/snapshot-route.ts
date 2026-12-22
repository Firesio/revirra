/** `/cdn/*`: public snapshots from R2 and the planet overview, identical for every visitor. */

import type { Env } from "./cf-types.ts";
import { SNAPSHOT_CACHE_CONTROL, snapshotKey } from "./sector/snapshots.ts";
import { jsonResponse } from "./util.ts";

const SNAPSHOT_FILES = ["bootstrap.json", "highlights.json", "chronicle.json"] as const;

export async function readPublicSnapshot(url: URL, env: Env): Promise<Response> {
  const sector = env.SECTOR_DO.getByName(env.DEFAULT_SECTOR_ID);
  if (url.pathname === "/cdn/planet.json") return sector.fetch(new Request("https://sector.internal/rpc/planet"));
  const [, sectorId = "", fileName, extra] = url.pathname.split("/").filter(Boolean);
  const file = SNAPSHOT_FILES.find((f) => f === fileName);
  if (!file || extra !== undefined) return jsonResponse({ error: "not_found" }, 404);
  const key = snapshotKey(sectorId, file);
  let obj = await env.WORLD_BUCKET.get(key);
  if (!obj && sectorId === env.DEFAULT_SECTOR_ID) {
    // First visitor of a fresh sector: booting the Durable Object publishes the snapshots.
    await sector.fetch(new Request("https://sector.internal/status"));
    obj = await env.WORLD_BUCKET.get(key);
  }
  if (!obj) return jsonResponse({ error: "snapshot_not_found" }, 404);
  return new Response(await obj.text(), {
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": SNAPSHOT_CACHE_CONTROL },
  });
}
