/**
 * Localhost-only dev sector control routes (`/api/dev/sector/*`) for seeding baked chunks,
 * issuing `rvr_live_` PATs, advancing sub-ticks, injecting weather/directives, and inspecting state.
 * Always returns 404 unless `env.PUBLIC_ORIGIN.startsWith("http://localhost")`.
 */

import type { OAuthServer } from "./auth/oauth.ts";
import type { Env } from "./cf-types.ts";
import { isRecord, jsonResponse, parseJson, readString } from "./util.ts";

function isLocalhostDev(env: Env): boolean {
  return env.PUBLIC_ORIGIN.startsWith("http://localhost");
}

async function handleDevInit(request: Request, env: Env, oauth: OAuthServer): Promise<Response> {
  const rawText = await request.text();
  const parsed = parseJson(rawText);
  if (!isRecord(parsed)) {
    return jsonResponse({ error: "invalid_json" }, 400);
  }
  const sectorId = readString(parsed, "sector_id") ?? env.DEFAULT_SECTOR_ID;
  const stub = env.SECTOR_DO.getByName(sectorId);
  const res = await stub.fetch(
    new Request("https://sector.internal/rpc/dev-init", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: rawText,
    }),
  );
  if (!res.ok) {
    return res;
  }
  const body = parseJson(await res.text());
  const unitsOut: { unit_id: string; callsign: string; token: string }[] = [];
  if (isRecord(body) && Array.isArray(body["units"])) {
    for (const item of body["units"]) {
      if (!isRecord(item)) {
        continue;
      }
      const unitId = readString(item, "unit_id");
      const callsign = readString(item, "callsign") ?? unitId ?? "";
      if (!unitId) {
        continue;
      }
      const token = await oauth.issuePersonalAccessToken("dev-sponsor", unitId);
      unitsOut.push({ unit_id: unitId, callsign, token });
    }
  }
  return jsonResponse({ ok: true, sector_id: sectorId, units: unitsOut });
}

export async function handleDevSectorRoute(
  request: Request,
  url: URL,
  env: Env,
  oauth: OAuthServer,
): Promise<Response> {
  if (!isLocalhostDev(env)) {
    return jsonResponse({ error: "not_found" }, 404);
  }
  const sectorId = url.searchParams.get("sector") ?? env.DEFAULT_SECTOR_ID;
  if (url.pathname === "/api/dev/sector/init" && request.method === "POST") {
    return handleDevInit(request, env, oauth);
  }
  if (url.pathname === "/api/dev/sector/advance" && request.method === "POST") {
    const stub = env.SECTOR_DO.getByName(sectorId);
    return stub.fetch(
      new Request("https://sector.internal/rpc/dev-advance", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: await request.text(),
      }),
    );
  }
  if (url.pathname === "/api/dev/sector/event" && request.method === "POST") {
    const stub = env.SECTOR_DO.getByName(sectorId);
    return stub.fetch(
      new Request("https://sector.internal/rpc/dev-event", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: await request.text(),
      }),
    );
  }
  if (url.pathname === "/api/dev/sector/inspect" && request.method === "GET") {
    return env.SECTOR_DO.getByName(sectorId).fetch(new Request("https://sector.internal/rpc/dev-inspect"));
  }
  return jsonResponse({ error: "not_found" }, 404);
}
