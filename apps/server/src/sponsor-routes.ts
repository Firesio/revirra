/** `/api/sponsor/*`: the web console, authenticated by the session cookie only. */

import { resolveSponsor } from "./auth/identity.ts";
import type { Env } from "./cf-types.ts";
import { isLocalDevRequest, isRecord, jsonResponse, parseJson } from "./util.ts";

const ACTIONS = new Set(["deploy", "directive", "ping"]);

export function isOriginAllowed(origin: string | null, allowedCsv: string): boolean {
  if (!origin) return false;
  return allowedCsv.split(",").map((s) => s.trim()).includes(origin);
}

function toSector(env: Env, sectorId: string, path: string, body: Record<string, unknown>): Promise<Response> {
  return env.SECTOR_DO.getByName(sectorId).fetch(
    new Request(`https://sector.internal${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
  );
}

export async function handleSponsorRoute(request: Request, url: URL, env: Env, sectorId: string, nowMs: number): Promise<Response> {
  const action = url.pathname.slice("/api/sponsor/".length);
  const isMe = action === "me" && request.method === "GET";
  if (!isMe && !(ACTIONS.has(action) && request.method === "POST")) return jsonResponse({ error: "not_found" }, 404);
  const sponsor = await resolveSponsor(request, url, env, nowMs);
  if (!sponsor) return jsonResponse({ error: "unauthorized" }, 401);
  if (isMe) {
    const res = await toSector(env, sectorId, "/rpc/node", { sponsor_id: sponsor.sponsor_id });
    const node = parseJson(await res.text());
    return res.ok && isRecord(node) ? jsonResponse({ sponsor_id: sponsor.sponsor_id, ...node }) : jsonResponse({ error: "sector_not_ready" }, 503);
  }
  if (!isOriginAllowed(request.headers.get("origin"), env.ALLOWED_ORIGINS) && !isLocalDevRequest(env.PUBLIC_ORIGIN, url)) {
    return jsonResponse({ error: "forbidden_origin" }, 403);
  }
  const payload = parseJson(await request.text());
  if (!isRecord(payload)) return jsonResponse({ error: "invalid_json" }, 400);
  return toSector(env, sectorId, "/rpc/sponsor", { kind: action, sponsor_id: sponsor.sponsor_id, payload });
}
