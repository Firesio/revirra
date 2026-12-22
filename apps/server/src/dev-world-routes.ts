/**
 * Localhost-only world controls (`/api/dev/world/*`): advance time, inject weather, change
 * pacing, inspect. Always 404 unless both the configured origin and the host are loopback.
 */

import type { Env } from "./cf-types.ts";
import { worldStub } from "./world-stub.ts";
import { isLocalDevRequest, jsonResponse } from "./util.ts";

const ROUTES: Readonly<Record<string, string>> = {
  "POST /api/dev/world/advance": "/rpc/dev-advance",
  "POST /api/dev/world/event": "/rpc/dev-event",
  "POST /api/dev/world/pacing": "/rpc/dev-pacing",
  "GET /api/dev/world/inspect": "/rpc/dev-inspect",
};

export async function handleDevWorldRoute(request: Request, url: URL, env: Env): Promise<Response> {
  const target = ROUTES[`${request.method} ${url.pathname}`];
  if (!target || !isLocalDevRequest(env.PUBLIC_ORIGIN, url)) return jsonResponse({ error: "not_found" }, 404);
  const body = request.method === "POST" ? await request.text() : null;
  return worldStub(env).fetch(
    new Request(`https://world.internal${target}`, { method: request.method, headers: { "content-type": "application/json" }, body }),
  );
}
