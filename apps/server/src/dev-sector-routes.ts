/**
 * Localhost-only world controls (`/api/dev/sector/*`): advance time, inject weather, change
 * pacing, inspect. Always 404 unless both the configured origin and the host are loopback.
 */

import type { Env } from "./cf-types.ts";
import { isLocalDevRequest, jsonResponse } from "./util.ts";

const ROUTES: Readonly<Record<string, string>> = {
  "POST /api/dev/sector/advance": "/rpc/dev-advance",
  "POST /api/dev/sector/event": "/rpc/dev-event",
  "POST /api/dev/sector/pacing": "/rpc/dev-pacing",
  "GET /api/dev/sector/inspect": "/rpc/dev-inspect",
};

export async function handleDevSectorRoute(request: Request, url: URL, env: Env, sectorId: string): Promise<Response> {
  const target = ROUTES[`${request.method} ${url.pathname}`];
  if (!target || !isLocalDevRequest(env.PUBLIC_ORIGIN, url)) return jsonResponse({ error: "not_found" }, 404);
  const body = request.method === "POST" ? await request.text() : null;
  return env.SECTOR_DO.getByName(sectorId).fetch(
    new Request(`https://sector.internal${target}`, { method: request.method, headers: { "content-type": "application/json" }, body }),
  );
}
