/**
 * Stateless Worker Gateway router:
 * - `/healthz`
 * - `/.well-known/oauth-protected-resource`, `/.well-known/oauth-authorization-server`
 * - `/oauth/register`, `/oauth/authorize`, `/oauth/token`, `/auth/*`
 * - `/mcp` (Streamable HTTP MCP, OAuth 2.1 bearer token): the only way an agent connects
 * - `/cdn/<sector>/(bootstrap|highlights|chronicle).json` (R2 + CDN Cache-Control, 0 DO hits)
 * - `/api/sponsor/(me|deploy|directive|ping)` (session cookie -> DO RPC)
 * - `/ws/spectator` (Origin-checked)
 */

import { handleAuthorizeRoute } from "./auth/authorize.ts";
import type { GitHubDeps } from "./auth/github.ts";
import { resolveSponsor } from "./auth/identity.ts";
import { handleAuthRoute } from "./auth/login.ts";
import { OAuthServer } from "./auth/oauth.ts";
import type { Env } from "./cf-types.ts";
import { handleDevSectorRoute } from "./dev-sector-routes.ts";
import { handleMcpRequest } from "./mcp/handler.ts";
import { createSectorBridge } from "./mcp/sector-bridge.ts";
import { SNAPSHOT_CACHE_CONTROL, snapshotKey } from "./sector/snapshots.ts";
import { handleSponsorRoute, isOriginAllowed } from "./sponsor-routes.ts";
import { formatStructuredLog, jsonResponse } from "./util.ts";

export interface GatewayDeps {
  log?: (line: string) => void;
  now?: () => number;
  /** Outbound calls to GitHub during sign-in. */
  fetchImpl?: GitHubDeps["fetchImpl"];
}

const SNAPSHOT_FILES = ["bootstrap.json", "highlights.json", "chronicle.json"] as const;

/** One live sector: only localhost may address another DO, so no client can spawn worlds. */
function resolveSectorId(url: URL, env: Env): string {
  const requested = url.searchParams.get("sector");
  return env.PUBLIC_ORIGIN.startsWith("http://localhost") && requested ? requested : env.DEFAULT_SECTOR_ID;
}

async function isRateLimited(request: Request, env: Env): Promise<boolean> {
  if (!env.AUTH_LIMITER) return false;
  const key = request.headers.get("cf-connecting-ip") ?? "unknown";
  return !(await env.AUTH_LIMITER.limit({ key })).success;
}

async function handleCdnRoute(url: URL, env: Env): Promise<Response> {
  const parts = url.pathname.split("/").filter(Boolean);
  const sectorId = parts[1] ?? "";
  const file = SNAPSHOT_FILES.find((f) => f === parts[2]);
  if (parts.length !== 3 || !file) return jsonResponse({ error: "not_found" }, 404);
  const key = snapshotKey(sectorId, file);
  let obj = await env.WORLD_BUCKET.get(key);
  if (!obj && sectorId === env.DEFAULT_SECTOR_ID) {
    // First visitor of a fresh sector: booting the Durable Object publishes the snapshots.
    await env.SECTOR_DO.getByName(sectorId).fetch(new Request("https://sector.internal/status"));
    obj = await env.WORLD_BUCKET.get(key);
  }
  if (!obj) return jsonResponse({ error: "snapshot_not_found" }, 404);
  return new Response(await obj.text(), {
    status: 200,
    headers: {
      "content-type": obj.httpMetadata?.contentType ?? "application/json; charset=utf-8",
      "cache-control": obj.httpMetadata?.cacheControl ?? SNAPSHOT_CACHE_CONTROL,
    },
  });
}

async function handleMcpRoute(request: Request, url: URL, env: Env, oauth: OAuthServer, deps: GatewayDeps): Promise<Response> {
  const auth = await oauth.verifyBearerToken(request.headers.get("authorization"));
  if (!auth) {
    return jsonResponse({ error: "unauthorized" }, 401, {
      "www-authenticate": `Bearer resource_metadata="${env.PUBLIC_ORIGIN}/.well-known/oauth-protected-resource"`,
    });
  }
  const res = await handleMcpRequest(request, auth.sponsor_id, createSectorBridge(env, resolveSectorId(url, env)));
  deps.log?.(formatStructuredLog(env.CF_VERSION_METADATA, "mcp_call", { sponsor: auth.sponsor_id, status: res.status }));
  return res;
}

async function routeAuth(request: Request, url: URL, env: Env, oauth: OAuthServer, deps: GatewayDeps): Promise<Response | null> {
  const path = url.pathname;
  const isAuthPath = path === "/oauth/register" || path === "/oauth/token" || path === "/oauth/authorize" || path.startsWith("/auth/");
  if (!isAuthPath) return null;
  if (await isRateLimited(request, env)) return jsonResponse({ error: "rate_limited" }, 429);
  const nowMs = (deps.now ?? Date.now)();
  if (path === "/oauth/register" && request.method === "POST") return oauth.registerClient(await request.text());
  if (path === "/oauth/token" && request.method === "POST") return oauth.handleTokenRequest(new URLSearchParams(await request.text()));
  if (path === "/oauth/authorize") return handleAuthorizeRoute(request, url, env, oauth, await resolveSponsor(request, url, env, nowMs));
  return handleAuthRoute(request, url, env, { nowMs, fetchImpl: deps.fetchImpl ?? ((input, init) => fetch(input, init)) });
}

function routeMetadata(url: URL, env: Env, oauth: OAuthServer): Response | null {
  if (url.pathname === "/healthz") return jsonResponse({ ok: true, version: env.CF_VERSION_METADATA?.id ?? "dev" });
  if (url.pathname === "/.well-known/oauth-protected-resource" || url.pathname === "/.well-known/oauth-protected-resource/mcp") {
    return oauth.protectedResourceMetadata();
  }
  return url.pathname === "/.well-known/oauth-authorization-server" ? oauth.authorizationServerMetadata() : null;
}

async function routeSector(request: Request, url: URL, env: Env, deps: GatewayDeps): Promise<Response | null> {
  const sectorId = resolveSectorId(url, env);
  if (url.pathname.startsWith("/api/sponsor/")) return handleSponsorRoute(request, url, env, sectorId, (deps.now ?? Date.now)());
  if (url.pathname.startsWith("/api/dev/sector/")) return handleDevSectorRoute(request, url, env, sectorId);
  const stub = env.SECTOR_DO.getByName(sectorId);
  if (url.pathname === "/api/sector/status" && request.method === "GET") return stub.fetch(new Request("https://sector.internal/status"));
  if (url.pathname === "/cdn/planet.json" && request.method === "GET") return stub.fetch(new Request("https://sector.internal/rpc/planet"));
  if (url.pathname.startsWith("/cdn/") && request.method === "GET") return handleCdnRoute(url, env);
  if (url.pathname !== "/ws/spectator") return null;
  if (!isOriginAllowed(request.headers.get("origin"), env.ALLOWED_ORIGINS)) return jsonResponse({ error: "forbidden_origin" }, 403);
  return stub.fetch(request);
}

export async function handleGatewayRequest(request: Request, env: Env, deps: GatewayDeps = {}): Promise<Response> {
  const url = new URL(request.url);
  const oauth = new OAuthServer(env.DB, env.PUBLIC_ORIGIN, deps.now);
  if (url.pathname === "/mcp") return handleMcpRoute(request, url, env, oauth, deps);
  const res = (await routeAuth(request, url, env, oauth, deps)) ?? routeMetadata(url, env, oauth) ?? (await routeSector(request, url, env, deps));
  if (res) return res;
  return env.ASSETS ? env.ASSETS.fetch(request) : jsonResponse({ error: "not_found" }, 404);
}
