/** `/mcp`: the door of the endpoint. Origin, bearer token and budget are settled here. */

import { Hono } from "hono";
import { bearerChallenge, sponsorOfToken } from "../auth/provider.ts";
import type { GatewayEnv } from "../context.ts";
import { isOriginAllowed, isSponsorLimited } from "../guards.ts";
import { formatStructuredLog, jsonResponse } from "../util.ts";
import { earthOf } from "../world/world-do.ts";
import { handleMcpRequest } from "./handler.ts";

const SATURATED = { jsonrpc: "2.0", id: null, error: { code: -32000, message: "[CARRIER: SATURATED] uplink window full; hold for a minute" } };

export const mcpRoutes = new Hono<GatewayEnv>().all("/mcp", async (c) => {
  const origin = c.req.header("origin");
  if (origin && !isOriginAllowed(origin, c.env.ALLOWED_ORIGINS)) return jsonResponse({ error: "forbidden_origin" }, 403);
  const header = c.req.header("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  const sponsorId = token ? await sponsorOfToken(c.env, token) : null;
  if (sponsorId === null) {
    return jsonResponse({ error: "unauthorized" }, 401, { "www-authenticate": bearerChallenge(c.env, token !== "") });
  }
  if (await isSponsorLimited(c.env, sponsorId)) return jsonResponse(SATURATED, 429, { "retry-after": "60" });
  const res = await handleMcpRequest(c.req.raw, sponsorId, earthOf(c.env));
  c.env.DEPS.log?.(formatStructuredLog(c.env.CF_VERSION_METADATA, "mcp_call", { sponsor: sponsorId, status: res.status }));
  return res;
});
