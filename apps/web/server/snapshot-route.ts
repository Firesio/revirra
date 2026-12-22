/**
 * `/cdn/*`: what every visitor may see, identical for all of them, so the edge cache answers
 * most requests. The world snapshot is read from R2 and does not wake the Durable Object.
 */

import { jsonResponse } from "./util.ts";
import { WORLD_SNAPSHOT_KEY, publicJson } from "./world/snapshots.ts";
import { earthOf } from "./world/world-do.ts";

/** `/cdn/ground/<region>.json` and `/cdn/units/<id>.json`, answered by the world itself. */
const DETAIL_ROUTE = /^\/cdn\/(ground|units)\/([\w-]{1,40})\.json$/;

async function readWorldSnapshot(env: Env): Promise<Response> {
  let stored = await env.WORLD_BUCKET.get(WORLD_SNAPSHOT_KEY);
  if (!stored) {
    // First visitor ever: starting the world publishes the snapshot.
    await earthOf(env).status();
    stored = await env.WORLD_BUCKET.get(WORLD_SNAPSHOT_KEY);
  }
  return stored ? publicJson(await stored.text()) : jsonResponse({ error: "snapshot_not_found" }, 404);
}

export async function readPublicSnapshot(url: URL, env: Env): Promise<Response> {
  if (url.pathname === "/cdn/world.json") return readWorldSnapshot(env);
  const [, kind, id] = DETAIL_ROUTE.exec(url.pathname) ?? [];
  if (!kind || !id) return jsonResponse({ error: "not_found" }, 404);
  if (kind === "ground") return publicJson(JSON.stringify(await earthOf(env).groundRegion(id)));
  const unit = await earthOf(env).unitDetail(id);
  return unit ? publicJson(JSON.stringify(unit)) : jsonResponse({ error: "not_found" }, 404);
}
