/**
 * Stateless Worker Gateway router:
 * - `/healthz`
 * - `/.well-known/oauth-protected-resource[/mcp]`, `/.well-known/oauth-authorization-server`
 * - `/oauth/register`, `/oauth/authorize`, `/oauth/token`, `/auth/*`
 * - `/mcp` (Streamable HTTP MCP, OAuth 2.1 bearer token): the only way an agent connects
 * - `/cdn/*` (public snapshots, answered from the edge cache of `PublicSnapshots`)
 * - `/s/<id>` (the page of one story, answered from the same edge cache)
 * - `/api/sponsor/*` (session cookie: own node, deploy, directive, ping, connected agents)
 * - `/ws/spectator` (Origin-checked)
 */

import { Hono } from "hono";
import { authRoutes } from "./auth/routes.ts";
import type { GatewayDeps, GatewayEnv } from "./context.ts";
import { devWorldRoutes } from "./dev-world-routes.ts";
import { isOriginAllowed } from "./guards.ts";
import { mcpRoutes } from "./mcp/route.ts";
import { readPublicSnapshot } from "./snapshot-route.ts";
import { sponsorRoutes } from "./sponsor-routes.ts";
import { jsonResponse } from "./util.ts";
import { earthOf } from "./world/world-do.ts";

export type { GatewayDeps };

const app = new Hono<GatewayEnv>();

app.all("/healthz", (c) => jsonResponse({ ok: true, version: c.env.CF_VERSION_METADATA?.id ?? "dev" }));
app.route("/", mcpRoutes);
app.route("/", authRoutes);
app.route("/", sponsorRoutes);
app.route("/", devWorldRoutes);
app.get("/cdn/*", (c) => c.env.DEPS.fetchSnapshot?.(c.req.raw) ?? readPublicSnapshot(new URL(c.req.url), c.env));
app.get("/s/:id", (c) => c.env.DEPS.fetchSnapshot?.(c.req.raw) ?? readPublicSnapshot(new URL(c.req.url), c.env));
app.get("/api/world/status", async (c) => jsonResponse(await earthOf(c.env).status()));
app.all("/ws/spectator", (c) => {
  if (!isOriginAllowed(c.req.header("origin"), c.env.ALLOWED_ORIGINS)) return jsonResponse({ error: "forbidden_origin" }, 403);
  return earthOf(c.env).fetch(c.req.raw);
});
app.notFound((c) => c.env.DEPS.fetchPage?.(c.req.raw) ?? c.env.ASSETS.fetch(c.req.raw));

export async function handleGatewayRequest(request: Request, env: Env, deps: GatewayDeps = {}): Promise<Response> {
  return app.fetch(request, { ...env, DEPS: deps });
}
