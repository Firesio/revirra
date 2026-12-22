/**
 * Localhost-only world controls (`/api/dev/world/*`): advance time, inject weather, change
 * pacing, inspect. Always 404 unless both the configured origin and the host are loopback.
 */

import { devAdvanceSchema, devEventSchema, devPacingSchema } from "@revirra/contract";
import { Hono } from "hono";
import * as z from "zod/mini";
import type { GatewayContext, GatewayEnv } from "./context.ts";
import { isLocalDevRequest, jsonResponse } from "./util.ts";
import { earthOf } from "./world/world-do.ts";

const notFound = (): Response => jsonResponse({ error: "not_found" }, 404);
const readJson = (c: GatewayContext): Promise<unknown> => c.req.json().catch(() => ({}));
const answer = (reply: { ok: boolean }): Response => jsonResponse(reply, reply.ok ? 200 : 400);

export const devWorldRoutes = new Hono<GatewayEnv>();

devWorldRoutes.use("/api/dev/world/*", async (c, next) => {
  if (!isLocalDevRequest(c.env.PUBLIC_ORIGIN, new URL(c.req.url))) return notFound();
  await next();
  return undefined;
});

devWorldRoutes.post("/api/dev/world/advance", async (c) => {
  const input = z.safeParse(devAdvanceSchema, await readJson(c));
  return answer(await earthOf(c.env).devAdvance(input.data?.count ?? 1));
});

devWorldRoutes.post("/api/dev/world/event", async (c) => {
  const input = z.safeParse(devEventSchema, await readJson(c));
  return input.success ? answer(await earthOf(c.env).devEvent(input.data)) : jsonResponse({ ok: false, error: "invalid_event" }, 400);
});

devWorldRoutes.post("/api/dev/world/pacing", async (c) => {
  const input = z.safeParse(devPacingSchema, await readJson(c));
  return answer(await earthOf(c.env).devPacing(input.data?.mode ?? ""));
});

devWorldRoutes.get("/api/dev/world/inspect", async (c) => jsonResponse(await earthOf(c.env).devInspect()));

devWorldRoutes.all("/api/dev/world/*", notFound);
