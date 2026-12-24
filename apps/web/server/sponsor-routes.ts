/** `/api/sponsor/*`: the web console, authenticated by the session cookie only. */

import {
  directiveRequestSchema,
  disconnectRequestSchema,
  parseDeployRequest,
  pingRequestSchema,
  type AgentsReply,
  type HomeView,
  type OrderReply,
  type SponsorNodeReply,
} from "@revirra/contract";
import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import * as z from "zod/mini";
import { disconnectAgent, listConnectedAgents } from "./auth/connected-agents.ts";
import { resolveSponsor } from "./auth/identity.ts";
import type { GatewayContext, GatewayEnv } from "./context.ts";
import { isSponsorLimited, isWriteAllowed } from "./guards.ts";
import { jsonResponse } from "./util.ts";
import type { OrderOutcome } from "./world/world-orders.ts";
import { earthOf } from "./world/world-do.ts";

const signedIn = createMiddleware<GatewayEnv>(async (c, next) => {
  const sponsor = await resolveSponsor(c);
  if (!sponsor) return jsonResponse({ error: "unauthorized" }, 401);
  if (await isSponsorLimited(c.env, sponsor.sponsor_id)) return jsonResponse({ error: "rate_limited" }, 429, { "retry-after": "60" });
  c.set("sponsorId", sponsor.sponsor_id);
  await next();
  return undefined;
});

const sameOrigin = createMiddleware<GatewayEnv>(async (c, next) => {
  if (!isWriteAllowed(c)) return jsonResponse({ error: "forbidden_origin" }, 403);
  await next();
  return undefined;
});

/** The body as JSON, or `undefined` when it is none. */
const readJson = (c: GatewayContext): Promise<unknown> => c.req.json().catch(() => undefined);

const refusal = (error: string, status = 400): Response => jsonResponse({ ok: false, error } satisfies OrderReply, status);

/** A request that fits its schema, or the response that refuses it. */
async function readInput<T>(c: GatewayContext, schema: z.ZodMiniType<T>): Promise<{ data: T } | { refused: Response }> {
  const raw = await readJson(c);
  if (raw === undefined) return { refused: jsonResponse({ error: "invalid_json" }, 400) };
  const parsed = z.safeParse(schema, raw);
  return parsed.success ? { data: parsed.data } : { refused: jsonResponse({ error: "invalid_request" }, 400) };
}

function orderResponse(outcome: OrderOutcome): Response {
  return outcome.ok ? jsonResponse(outcome satisfies OrderReply) : refusal(outcome.error, outcome.status);
}

export const sponsorRoutes = new Hono<GatewayEnv>();

sponsorRoutes.get("/api/sponsor/me", signedIn, async (c) => {
  const overview = await earthOf(c.env).sponsorNode(c.var.sponsorId);
  return jsonResponse({ sponsor_id: c.var.sponsorId, ...overview } satisfies SponsorNodeReply);
});

/** `since`: the world minute of the last visit, as this browser remembers it. */
sponsorRoutes.get("/api/sponsor/home", signedIn, async (c) => {
  const since = /^\d{1,9}$/.exec(c.req.query("since") ?? "")?.[0];
  return jsonResponse(await earthOf(c.env).sponsorHome(c.var.sponsorId, since === undefined ? undefined : Number(since)) satisfies HomeView);
});

sponsorRoutes.get("/api/sponsor/agents", signedIn, async (c) => {
  const agents = await listConnectedAgents(c.env, c.var.sponsorId);
  return jsonResponse({ agents } satisfies AgentsReply);
});

sponsorRoutes.post("/api/sponsor/deploy", signedIn, sameOrigin, async (c) => {
  const raw = await readJson(c);
  if (raw === undefined) return jsonResponse({ error: "invalid_json" }, 400);
  const parsed = parseDeployRequest(raw);
  if (!parsed.ok) return refusal(parsed.error);
  return orderResponse(await earthOf(c.env).deploy(c.var.sponsorId, parsed.request));
});

sponsorRoutes.post("/api/sponsor/directive", signedIn, sameOrigin, async (c) => {
  const input = await readInput(c, directiveRequestSchema);
  if ("refused" in input) return input.refused;
  return orderResponse(await earthOf(c.env).signal("directive", c.var.sponsorId, input.data));
});

sponsorRoutes.post("/api/sponsor/ping", signedIn, sameOrigin, async (c) => {
  const input = await readInput(c, pingRequestSchema);
  if ("refused" in input) return input.refused;
  return orderResponse(await earthOf(c.env).signal("ping", c.var.sponsorId, input.data));
});

sponsorRoutes.post("/api/sponsor/disconnect", signedIn, sameOrigin, async (c) => {
  const input = await readInput(c, disconnectRequestSchema);
  if ("refused" in input) return input.refused;
  const found = await disconnectAgent(c.env, c.var.sponsorId, input.data.connection_id);
  return found ? jsonResponse({ ok: true } satisfies OrderReply) : jsonResponse({ error: "not_found" }, 404);
});

sponsorRoutes.all("/api/sponsor/*", () => jsonResponse({ error: "not_found" }, 404));
