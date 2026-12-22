/** `/mcp`: the door of the endpoint. Origin, bearer token and budget are settled here. */

import { Hono } from "hono";
import { OAuthServer } from "../auth/oauth.ts";
import { nowOf, type GatewayEnv } from "../context.ts";
import { isOriginAllowed, isSponsorLimited } from "../guards.ts";
import { formatStructuredLog, jsonResponse } from "../util.ts";
import { earthOf } from "../world/world-do.ts";
import { handleMcpRequest } from "./handler.ts";

const SATURATED = { jsonrpc: "2.0", id: null, error: { code: -32000, message: "[CARRIER: SATURATED] uplink window full; hold for a minute" } };

export const mcpRoutes = new Hono<GatewayEnv>().all("/mcp", async (c) => {
  const origin = c.req.header("origin");
  if (origin && !isOriginAllowed(origin, c.env.ALLOWED_ORIGINS)) return jsonResponse({ error: "forbidden_origin" }, 403);
  const oauth = new OAuthServer(c.env.DB, c.env.PUBLIC_ORIGIN, () => nowOf(c));
  const auth = await oauth.verifyBearerToken(c.req.header("authorization") ?? null);
  if (!auth) {
    return jsonResponse({ error: "unauthorized" }, 401, {
      "www-authenticate": `Bearer resource_metadata="${c.env.PUBLIC_ORIGIN}/.well-known/oauth-protected-resource"`,
    });
  }
  if (await isSponsorLimited(c.env, auth.sponsor_id)) return jsonResponse(SATURATED, 429, { "retry-after": "60" });
  const res = await handleMcpRequest(c.req.raw, auth.sponsor_id, earthOf(c.env));
  c.env.DEPS.log?.(formatStructuredLog(c.env.CF_VERSION_METADATA, "mcp_call", { sponsor: auth.sponsor_id, status: res.status }));
  return res;
});
