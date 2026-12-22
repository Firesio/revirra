/** OAuth endpoints and sign-in: everything that hands out a credential. */

import { Hono } from "hono";
import { createMiddleware } from "hono/factory";
import type { GatewayContext, GatewayEnv } from "../context.ts";
import { isAuthLimited, isWriteAllowed } from "../guards.ts";
import { isLocalDevRequest, jsonResponse } from "../util.ts";
import { handleAuthorizeRoute } from "./authorize.ts";
import { finishGitHubLogin, readGitHubConfig, startGitHubLogin } from "./github.ts";
import { resolveSponsor } from "./identity.ts";
import { devForm, finishDevLogin } from "./login.ts";
import { redirect, safeReturnPath } from "./pages.ts";
import { authorizationServer, resourceMetadata } from "./provider.ts";
import { endSession } from "./session.ts";

const isLocal = (c: GatewayContext): boolean => isLocalDevRequest(c.env.PUBLIC_ORIGIN, new URL(c.req.url));
const notFound = (): Response => jsonResponse({ error: "not_found" }, 404);

const budgeted = createMiddleware<GatewayEnv>(async (c, next) => {
  if (await isAuthLimited(c)) return jsonResponse({ error: "rate_limited" }, 429);
  await next();
  return undefined;
});

/** Loopback asks for a name; everywhere else it is GitHub or nothing. */
async function signIn(c: GatewayContext, step: "start" | "finish"): Promise<Response> {
  if (isLocal(c)) {
    if (step === "finish") return notFound();
    return devForm(c);
  }
  const config = readGitHubConfig(c.env);
  if (!config) return jsonResponse({ error: "sign_in_not_configured" }, 503);
  if (step === "start") return startGitHubLogin(c, config);
  return finishGitHubLogin(c, config, { fetchImpl: c.env.DEPS.fetchImpl ?? ((input, init) => fetch(input, init)) });
}

export const authRoutes = new Hono<GatewayEnv>();

for (const path of ["/oauth/register", "/oauth/token", "/oauth/authorize", "/auth/*"]) authRoutes.use(path, budgeted);

for (const path of ["/.well-known/oauth-protected-resource", "/.well-known/oauth-protected-resource/mcp"]) {
  authRoutes.get(path, (c) => jsonResponse(resourceMetadata(c.env)));
}
/** Discovery, registration, tokens and revocation are the library's. */
for (const path of ["/.well-known/oauth-authorization-server", "/oauth/register", "/oauth/token"]) {
  authRoutes.all(path, (c) => {
    const ctx = c.env.DEPS.ctx;
    if (!ctx) throw new Error("the OAuth endpoints need the Worker's execution context");
    return authorizationServer(c.env).fetch(c.req.raw, c.env, ctx);
  });
}
authRoutes.all("/oauth/authorize", async (c) => handleAuthorizeRoute(c, await resolveSponsor(c)));

authRoutes.post("/auth/logout", (c) => {
  if (!isWriteAllowed(c)) return jsonResponse({ error: "forbidden_origin" }, 403);
  endSession(c);
  return redirect(c, safeReturnPath(c.req.query("return_to")));
});
authRoutes.get("/auth/login", (c) => signIn(c, "start"));
authRoutes.post("/auth/login", (c) => (isLocal(c) ? finishDevLogin(c) : notFound()));
authRoutes.get("/auth/github/callback", (c) => signIn(c, "finish"));

authRoutes.all("/auth/*", notFound);
