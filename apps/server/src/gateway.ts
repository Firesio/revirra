/**
 * Stateless Worker Gateway router:
 * - `/healthz`
 * - `/.well-known/oauth-protected-resource`, `/.well-known/oauth-authorization-server`
 * - `/oauth/register`, `/oauth/authorize`, `/oauth/token`
 * - `/cdn/<sector>/(bootstrap|highlights|chronicle).json` (R2 + CDN Cache-Control, 0 DO hits)
 * - `/mcp` (Streamable HTTP MCP authenticated via OAuth 2.1 or `rvr_live_` PAT)
 * - `/api/sponsor/(deploy|directive|ping)` (GitHub OAuth + Turnstile check hook -> DO RPC)
 * - `/ws/spectator` (Origin-checked) and `/ws/agent` (Bearer-checked)
 */

import { sanitizeNodeId } from "@revirra/kernel";
import type { Env, JsonRecord } from "./cf-types.ts";
import { OAuthServer } from "./auth/oauth.ts";
import { handleDevAiChatCompletions } from "./dev-ai-proxy.ts";
import { handleDevSectorRoute } from "./dev-sector-routes.ts";
import { NODE_TOKEN_PREFIX, handleMcpRequest, type ColdBootContext, type McpSectorBridge, type McpTelemetryDelta } from "./mcp/handler.ts";
import { SNAPSHOT_CACHE_CONTROL, snapshotKey } from "./sector/snapshots.ts";
import { formatStructuredLog, isRecord, jsonResponse, parseJson, readString } from "./util.ts";

export interface GatewayDeps {
  verifyTurnstile?: (token: string, env: Env) => Promise<boolean>;
  verifySponsorSession?: (request: Request) => Promise<{ sponsor_id: string } | null>;
  mcpBridge?: (env: Env, sectorId: string) => McpSectorBridge;
  log?: (line: string) => void;
  now?: () => number;
}

const VALID_SNAPSHOT_FILES = new Set(["bootstrap.json", "highlights.json", "chronicle.json"]);

export function isOriginAllowed(origin: string | null, allowedCsv: string): boolean {
  if (!origin) {
    return false;
  }
  const allowed = allowedCsv
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return allowed.includes(origin);
}

function decodeDelta(raw: unknown): McpTelemetryDelta {
  if (!isRecord(raw)) {
    return { telemetry: "", rf_messages: [], pending_count: 0 };
  }
  const rfMessages: { src: string; body: string }[] = [];
  if (Array.isArray(raw["rf_messages"])) {
    for (const item of raw["rf_messages"]) {
      if (isRecord(item)) {
        rfMessages.push({ src: readString(item, "src") ?? "", body: readString(item, "body") ?? "" });
      }
    }
  }
  return {
    telemetry: readString(raw, "telemetry") ?? "",
    rf_messages: rfMessages,
    pending_count: typeof raw["pending_count"] === "number" ? raw["pending_count"] : 0,
  };
}

function fallbackBootContext(unitId: string): ColdBootContext {
  return {
    callsign: unitId,
    loadout: "MK-I",
    ordersText: "MISSION_ORDERS (standing baseline — do NOT ack): Preserve chassis.",
    telemetry: "[CARRIER: NOMINAL]",
  };
}

async function pollMcpAwait(stub: { fetch(req: Request): Promise<Response> }, unitId: string, maxWaitS: number): Promise<McpTelemetryDelta> {
  const deadline = Date.now() + Math.max(1, Math.min(25, maxWaitS)) * 1000;
  let last: McpTelemetryDelta = { telemetry: "[CARRIER: NOMINAL]", rf_messages: [], pending_count: 0 };
  while (true) {
    const res = await stub.fetch(new Request("https://sector.internal/rpc/mcp-await", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ unit_id: unitId }) }));
    const body = parseJson(await res.text());
    last = isRecord(body) ? decodeDelta(body["delta"]) : last;
    const hasSignal = last.rf_messages.length > 0 || last.telemetry.includes("DELTA_EVENTS:") || last.telemetry.includes("task idle");
    if (hasSignal || Date.now() + 1200 >= deadline) return last;
    await new Promise((resolve) => setTimeout(resolve, 1200));
  }
}

async function fetchNodeUnits(stub: { fetch(req: Request): Promise<Response> }, nodeId: string) {
  const res = await stub.fetch(new Request(`https://sector.internal/rpc/mcp-node-units?node=${encodeURIComponent(nodeId)}`));
  const body = parseJson(await res.text());
  if (!res.ok || !isRecord(body) || !Array.isArray(body["units"])) return [];
  const units: { unit_id: string; callsign: string; loadout: string }[] = [];
  for (const item of body["units"]) {
    if (!isRecord(item)) continue;
    const unit_id = readString(item, "unit_id");
    if (unit_id) units.push({ unit_id, callsign: readString(item, "callsign") ?? unit_id, loadout: readString(item, "loadout") ?? "MK-I" });
  }
  return units;
}

function defaultMcpBridge(env: Env, sectorId: string): McpSectorBridge {
  const stub = env.SECTOR_DO.getByName(sectorId);
  return {
    async executeTool(unitId, toolName, args, diagNote, expectedNodeId) {
      const res = await stub.fetch(
        new Request("https://sector.internal/rpc/mcp-call", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ unit_id: unitId, tool_name: toolName, args, diag_note: diagNote, ...(expectedNodeId ? { expected_node_id: expectedNodeId } : {}) }),
        }),
      );
      const body = parseJson(await res.text());
      if (!res.ok || !isRecord(body)) {
        const errResult = isRecord(body) ? readString(body, "result") : undefined;
        return { result: errResult ?? `[CMD_REJECTED] status=${String(res.status)}`, delta: { telemetry: "", rf_messages: [], pending_count: 0 } };
      }
      return { result: readString(body, "result") ?? `[CMD_ACCEPTED] ${toolName}`, delta: decodeDelta(body["delta"]) };
    },
    awaitTelemetry: (unitId, maxWaitS) => pollMcpAwait(stub, unitId, maxWaitS),
    async getColdBootContext(unitId): Promise<ColdBootContext> {
      const res = await stub.fetch(new Request(`https://sector.internal/rpc/mcp-boot?unit=${encodeURIComponent(unitId)}`));
      const body = parseJson(await res.text());
      if (!res.ok || !isRecord(body)) return fallbackBootContext(unitId);
      return { callsign: readString(body, "callsign") ?? unitId, loadout: readString(body, "loadout") ?? "MK-I", ordersText: readString(body, "ordersText") ?? "", telemetry: readString(body, "telemetry") ?? "" };
    },
    getNodeUnits: (nodeId) => fetchNodeUnits(stub, nodeId),
  };
}

async function handleCdnRoute(url: URL, env: Env): Promise<Response> {
  const parts = url.pathname.split("/").filter(Boolean);
  const sectorId = parts[1] ?? "";
  const file = parts[2] ?? "";
  if (parts.length !== 3 || !sectorId || !VALID_SNAPSHOT_FILES.has(file)) {
    return jsonResponse({ error: "not_found" }, 404);
  }
  const key = snapshotKey(sectorId, file === "highlights.json" ? "highlights.json" : file === "chronicle.json" ? "chronicle.json" : "bootstrap.json");
  const obj = await env.WORLD_BUCKET.get(key);
  if (!obj) {
    return jsonResponse({ error: "snapshot_not_found" }, 404);
  }
  const body = await obj.text();
  return new Response(body, {
    status: 200,
    headers: {
      "content-type": obj.httpMetadata?.contentType ?? "application/json; charset=utf-8",
      "cache-control": obj.httpMetadata?.cacheControl ?? SNAPSHOT_CACHE_CONTROL,
    },
  });
}

async function handleSponsorRoute(request: Request, url: URL, env: Env, oauth: OAuthServer, deps: GatewayDeps): Promise<Response> {
  if (request.method !== "POST") return jsonResponse({ error: "method_not_allowed" }, 405);
  const action = url.pathname.slice("/api/sponsor/".length);
  if (action !== "deploy" && action !== "directive" && action !== "ping") return jsonResponse({ error: "not_found" }, 404);
  const devSponsorHeader = request.headers.get("x-dev-sponsor")?.trim() ?? "";
  const safeDevSponsor = /^[a-zA-Z0-9._-]{1,48}$/.test(devSponsorHeader) ? devSponsorHeader : "local-operator";
  const sponsor = deps.verifySponsorSession
    ? await deps.verifySponsorSession(request)
    : env.PUBLIC_ORIGIN.startsWith("http://localhost") ? { sponsor_id: safeDevSponsor } : null;
  if (!sponsor) return jsonResponse({ error: "unauthorized" }, 401);
  const parsed = parseJson(await request.text());
  if (!isRecord(parsed)) return jsonResponse({ error: "invalid_json" }, 400);
  if (action === "deploy" && deps.verifyTurnstile) {
    const ok = await deps.verifyTurnstile(readString(parsed, "turnstile_token") ?? "", env);
    if (!ok) return jsonResponse({ error: "turnstile_failed" }, 403);
  }
  const sectorId = readString(parsed, "sector_id") ?? env.DEFAULT_SECTOR_ID;
  const payload: JsonRecord = isRecord(parsed["payload"]) ? parsed["payload"] : parsed;
  const res = await env.SECTOR_DO.getByName(sectorId).fetch(new Request("https://sector.internal/rpc/sponsor", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind: action, sponsor_id: sponsor.sponsor_id, payload }) }));
  if (action !== "deploy" || !res.ok) return res;
  const body = parseJson(await res.text());
  const unitId = isRecord(body) ? readString(body, "unit_id") : undefined;
  if (!isRecord(body) || !unitId) return jsonResponse(isRecord(body) ? body : { ok: true }, res.status);
  const mcpMode = (readString(parsed, "mcp_mode") ?? readString(payload, "mcp_mode")) === "unified" ? "unified" : "multi";
  const nodeId = sanitizeNodeId(sponsor.sponsor_id) || "node-local";
  const token = mcpMode === "unified"
    ? await oauth.issuePersonalAccessToken(sponsor.sponsor_id, `${NODE_TOKEN_PREFIX}${nodeId}`)
    : await oauth.issuePersonalAccessToken(sponsor.sponsor_id, unitId);
  return jsonResponse({
    ...body,
    token,
    ...(mcpMode === "unified" ? { node_token: token, node_id: nodeId } : {}),
    mcp_mode: mcpMode,
    mcp_url: `${env.PUBLIC_ORIGIN}/mcp`,
    ws_url: `${env.PUBLIC_ORIGIN.replace(/^http/, "ws")}/ws/agent?unit=${encodeURIComponent(unitId)}`,
  });
}

async function handleWsRoute(request: Request, url: URL, env: Env, oauth: OAuthServer): Promise<Response> {
  const sectorId = url.searchParams.get("sector") ?? env.DEFAULT_SECTOR_ID;
  if (url.pathname === "/ws/spectator") {
    if (!isOriginAllowed(request.headers.get("origin"), env.ALLOWED_ORIGINS)) {
      return jsonResponse({ error: "forbidden_origin" }, 403);
    }
    return env.SECTOR_DO.getByName(sectorId).fetch(request);
  }
  const auth = await oauth.verifyBearerToken(request.headers.get("authorization"));
  if (!auth) {
    return jsonResponse({ error: "unauthorized" }, 401);
  }
  const requestedUnit = url.searchParams.get("unit");
  if (requestedUnit && requestedUnit !== auth.unit_id) {
    return jsonResponse({ error: "unit_mismatch" }, 403);
  }
  return env.SECTOR_DO.getByName(sectorId).fetch(request);
}

async function handleMcpRoute(
  request: Request,
  url: URL,
  env: Env,
  oauth: OAuthServer,
  deps: GatewayDeps,
): Promise<Response> {
  const auth = await oauth.verifyBearerToken(request.headers.get("authorization"));
  if (!auth) {
    return jsonResponse({ error: "unauthorized" }, 401, {
      "www-authenticate": `Bearer resource_metadata="${env.PUBLIC_ORIGIN}/.well-known/oauth-protected-resource"`,
    });
  }
  const sectorId = url.searchParams.get("sector") ?? env.DEFAULT_SECTOR_ID;
  const bridge = deps.mcpBridge ? deps.mcpBridge(env, sectorId) : defaultMcpBridge(env, sectorId);
  const res = await handleMcpRequest(request, auth.unit_id, bridge);
  const log = deps.log ?? (() => undefined);
  log(formatStructuredLog(env.CF_VERSION_METADATA, "mcp_call", { unit: auth.unit_id, status: res.status }));
  return res;
}

async function routePublicAndOAuth(request: Request, url: URL, env: Env, oauth: OAuthServer): Promise<Response | null> {
  if (url.pathname === "/healthz") {
    return jsonResponse({ ok: true, version: env.CF_VERSION_METADATA?.id ?? "dev" });
  }
  if (url.pathname === "/api/dev/ai/chat/completions" && request.method === "POST") {
    return handleDevAiChatCompletions(request, env);
  }
  if (url.pathname.startsWith("/api/dev/sector/")) {
    return handleDevSectorRoute(request, url, env, oauth);
  }
  if (url.pathname === "/api/sector/status" && request.method === "GET") {
    const sectorId = url.searchParams.get("sector") ?? env.DEFAULT_SECTOR_ID;
    return env.SECTOR_DO.getByName(sectorId).fetch(new Request("https://sector.internal/status"));
  }
  if (url.pathname === "/.well-known/oauth-protected-resource") {
    return oauth.protectedResourceMetadata();
  }
  if (url.pathname === "/.well-known/oauth-authorization-server") {
    return oauth.authorizationServerMetadata();
  }
  if (url.pathname === "/oauth/register" && request.method === "POST") {
    return oauth.registerClient(await request.text());
  }
  if (url.pathname === "/oauth/token" && request.method === "POST") {
    return oauth.handleTokenRequest(new URLSearchParams(await request.text()));
  }
  return null;
}

export async function handleGatewayRequest(request: Request, env: Env, deps: GatewayDeps = {}): Promise<Response> {
  const url = new URL(request.url);
  const oauth = new OAuthServer(env.DB, env.PUBLIC_ORIGIN, deps.now);
  const publicRes = await routePublicAndOAuth(request, url, env, oauth);
  if (publicRes) {
    return publicRes;
  }
  if (url.pathname === "/cdn/planet.json" && request.method === "GET") {
    return env.SECTOR_DO.getByName(env.DEFAULT_SECTOR_ID).fetch(new Request("https://sector.internal/rpc/planet"));
  }
  if (url.pathname.startsWith("/cdn/") && request.method === "GET") {
    return handleCdnRoute(url, env);
  }
  if (url.pathname === "/mcp") {
    return handleMcpRoute(request, url, env, oauth, deps);
  }
  if (url.pathname.startsWith("/api/sponsor/")) {
    return handleSponsorRoute(request, url, env, oauth, deps);
  }
  if (url.pathname === "/ws/spectator" || url.pathname === "/ws/agent") {
    return handleWsRoute(request, url, env, oauth);
  }
  return env.ASSETS ? env.ASSETS.fetch(request) : jsonResponse({ error: "not_found" }, 404);
}
