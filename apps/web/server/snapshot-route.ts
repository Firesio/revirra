/**
 * `/cdn/*`: what every visitor may see, identical for all of them, so the edge cache answers
 * most requests. The world snapshot is read from R2 and does not wake the Durable Object.
 */

import { STORY_ROUTE, storyPage } from "./story-page.ts";
import { jsonResponse } from "./util.ts";
import { isRegion } from "./world/earth-grid.ts";
import { WORLD_SNAPSHOT_KEY, publicJson, publicMiss } from "./world/snapshots.ts";
import { earthOf } from "./world/world-do.ts";

/** `/cdn/ground/<region>.json`, `/cdn/units/<id>.json`, `/cdn/structures/<id>.json` and `/cdn/stories/<id>.json`, answered by the world itself. */
const DETAIL_ROUTE = /^\/cdn\/(ground|units|structures|stories)\/([\w-]{1,60})\.json$/;

async function readWorldSnapshot(env: Env): Promise<Response> {
  let stored = await env.WORLD_BUCKET.get(WORLD_SNAPSHOT_KEY);
  if (!stored) {
    // First visitor ever: starting the world publishes the snapshot.
    await earthOf(env).status();
    stored = await env.WORLD_BUCKET.get(WORLD_SNAPSHOT_KEY);
  }
  return stored ? publicJson(await stored.text()) : jsonResponse({ error: "snapshot_not_found" }, 404);
}

function readDetail(env: Env, kind: string, id: string) {
  if (kind === "stories") return earthOf(env).taleDetail(id);
  return kind === "units" ? earthOf(env).unitDetail(id) : earthOf(env).structureDetail(id);
}

/**
 * Anybody may ask for any id, and every new id misses the cache. So an id that cannot name a
 * region never reaches `WorldDO`, and "nothing here" is cached like any other answer.
 */
export async function readPublicSnapshot(url: URL, env: Env): Promise<Response> {
  if (url.pathname === "/cdn/world.json") return readWorldSnapshot(env);
  const [, story] = STORY_ROUTE.exec(url.pathname) ?? [];
  if (story) return storyPage(env.PUBLIC_ORIGIN, story, await earthOf(env).taleDetail(story));
  const [, kind, id] = DETAIL_ROUTE.exec(url.pathname) ?? [];
  if (!kind || !id) return jsonResponse({ error: "not_found" }, 404);
  if (kind === "ground") return isRegion(id) ? publicJson(JSON.stringify(await earthOf(env).groundRegion(id))) : publicMiss();
  const detail = await readDetail(env, kind, id);
  return detail ? publicJson(JSON.stringify(detail)) : publicMiss();
}
