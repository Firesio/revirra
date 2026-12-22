/** `/api/sponsor/*`: the web console, authenticated by the session cookie only. */

import { disconnectAgent, listConnectedAgents } from "./auth/connected-agents.ts";
import { resolveSponsor } from "./auth/identity.ts";
import type { Env, JsonRecord } from "./cf-types.ts";
import { worldStub } from "./world-stub.ts";
import { isLocalDevRequest, isRecord, jsonResponse, parseJson, readString } from "./util.ts";

const WORLD_ACTIONS = new Set(["deploy", "directive", "ping"]);
const ROUTES = new Set(["GET me", "GET agents", "POST deploy", "POST directive", "POST ping", "POST disconnect"]);

export function isOriginAllowed(origin: string | null, allowedCsv: string): boolean {
  if (!origin) return false;
  return allowedCsv.split(",").map((s) => s.trim()).includes(origin);
}

/** One budget per sponsor, shared by their agents and the web console. */
export async function isSponsorLimited(env: Env, sponsorId: string): Promise<boolean> {
  return env.SPONSOR_LIMITER ? !(await env.SPONSOR_LIMITER.limit({ key: sponsorId })).success : false;
}

function toWorld(env: Env, path: string, body: JsonRecord): Promise<Response> {
  return worldStub(env).fetch(
    new Request(`https://world.internal${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
  );
}

async function readOwnNode(env: Env, sponsorId: string): Promise<Response> {
  const res = await toWorld(env, "/rpc/node", { sponsor_id: sponsorId });
  const node = parseJson(await res.text());
  return res.ok && isRecord(node) ? jsonResponse({ sponsor_id: sponsorId, ...node }) : jsonResponse({ error: "world_not_ready" }, 503);
}

async function handleCommand(request: Request, env: Env, action: string, sponsorId: string, nowMs: number): Promise<Response> {
  const payload = parseJson(await request.text());
  if (!isRecord(payload)) return jsonResponse({ error: "invalid_json" }, 400);
  if (WORLD_ACTIONS.has(action)) return toWorld(env, "/rpc/sponsor", { kind: action, sponsor_id: sponsorId, payload });
  const found = await disconnectAgent(env.DB, sponsorId, readString(payload, "connection_id") ?? "", nowMs);
  return found ? jsonResponse({ ok: true }) : jsonResponse({ error: "not_found" }, 404);
}

export async function handleSponsorRoute(request: Request, url: URL, env: Env, nowMs: number): Promise<Response> {
  const action = url.pathname.slice("/api/sponsor/".length);
  if (!ROUTES.has(`${request.method} ${action}`)) return jsonResponse({ error: "not_found" }, 404);
  const sponsor = await resolveSponsor(request, url, env, nowMs);
  if (!sponsor) return jsonResponse({ error: "unauthorized" }, 401);
  if (await isSponsorLimited(env, sponsor.sponsor_id)) return jsonResponse({ error: "rate_limited" }, 429, { "retry-after": "60" });
  if (action === "me") return readOwnNode(env, sponsor.sponsor_id);
  if (action === "agents") return jsonResponse({ agents: await listConnectedAgents(env.DB, sponsor.sponsor_id, nowMs) });
  if (!isOriginAllowed(request.headers.get("origin"), env.ALLOWED_ORIGINS) && !isLocalDevRequest(env.PUBLIC_ORIGIN, url)) {
    return jsonResponse({ error: "forbidden_origin" }, 403);
  }
  return handleCommand(request, env, action, sponsor.sponsor_id, nowMs);
}
