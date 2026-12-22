/**
 * `/auth/*`: one session cookie for the web console and MCP consent. Production signs in
 * with GitHub; `wrangler dev` on loopback asks for a name instead, then behaves the same.
 */

import type { Env } from "../cf-types.ts";
import { isLocalDevRequest, jsonResponse } from "../util.ts";
import { finishGitHubLogin, readGitHubConfig, startGitHubLogin, type GitHubDeps } from "./github.ts";
import { sessionSecret } from "./identity.ts";
import { escapeHtml, htmlPage, redirect, safeReturnPath } from "./responses.ts";
import { SESSION_COOKIE, SESSION_TTL_SEC, cookieHeader, sealCookie } from "./session.ts";

/** Matches node id rules, so two names never collapse into one node. */
const DEV_NAME = /^[a-z0-9]([a-z0-9-]{0,30}[a-z0-9])?$/;

function devForm(returnTo: string): Response {
  return htmlPage("Sign in (local)", `<h1>Local sign-in</h1><p>Pick any name. Each name is its own Recovery Node.</p>
<form method="post" action="/auth/login"><input type="hidden" name="return_to" value="${escapeHtml(returnTo)}"><input name="name" value="dev" required maxlength="32" pattern="[A-Za-z0-9\\-]+" autofocus><button>Sign in</button></form>`);
}

async function finishDevLogin(request: Request, url: URL, env: Env, nowMs: number): Promise<Response> {
  if (request.headers.get("origin") !== url.origin) return jsonResponse({ error: "forbidden_origin" }, 403);
  const form = new URLSearchParams(await request.text());
  const name = form.get("name")?.trim().toLowerCase() ?? "";
  const secret = sessionSecret(env, url);
  if (!DEV_NAME.test(name) || !secret) return jsonResponse({ error: "invalid_name" }, 400);
  const session = await sealCookie(secret, { p: "session", sub: `dev-${name}`, exp: nowMs + SESSION_TTL_SEC * 1000 });
  return redirect(safeReturnPath(form.get("return_to")), [cookieHeader(SESSION_COOKIE, session, SESSION_TTL_SEC, env.PUBLIC_ORIGIN)]);
}

export async function handleAuthRoute(request: Request, url: URL, env: Env, deps: GitHubDeps): Promise<Response> {
  const route = `${request.method} ${url.pathname}`;
  if (route === "POST /auth/logout") {
    return redirect(safeReturnPath(url.searchParams.get("return_to")), [cookieHeader(SESSION_COOKIE, "", 0, env.PUBLIC_ORIGIN)]);
  }
  if (isLocalDevRequest(env.PUBLIC_ORIGIN, url)) {
    if (route === "GET /auth/login") return devForm(safeReturnPath(url.searchParams.get("return_to")));
    if (route === "POST /auth/login") return finishDevLogin(request, url, env, deps.nowMs);
    return jsonResponse({ error: "not_found" }, 404);
  }
  if (route !== "GET /auth/login" && route !== "GET /auth/github/callback") return jsonResponse({ error: "not_found" }, 404);
  const config = readGitHubConfig(env);
  if (!config) return jsonResponse({ error: "sign_in_not_configured" }, 503);
  return route === "GET /auth/login" ? startGitHubLogin(url, env, config, deps.nowMs) : finishGitHubLogin(request, url, env, config, deps);
}
