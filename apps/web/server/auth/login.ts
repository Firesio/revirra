/**
 * `/auth/*`: one session cookie for the web console and MCP consent. Production signs in
 * with GitHub; `wrangler dev` on loopback asks for a name instead, then behaves the same.
 */

import { html } from "hono/html";
import { nowOf, type GatewayContext } from "../context.ts";
import { jsonResponse } from "../util.ts";
import { sessionSecret } from "./identity.ts";
import { htmlPage, redirect, safeReturnPath } from "./pages.ts";
import { startSession } from "./session.ts";

/** Matches node id rules, so two names never collapse into one node. */
const DEV_NAME = /^[a-z0-9]([a-z0-9-]{0,30}[a-z0-9])?$/;

export function devForm(c: GatewayContext): Promise<Response> {
  const returnTo = safeReturnPath(c.req.query("return_to"));
  return htmlPage(c, "Sign in (local)", html`<h1>Local sign-in</h1><p>Pick any name. Each name is its own Recovery Node.</p>
<form method="post" action="/auth/login"><input type="hidden" name="return_to" value="${returnTo}"><input name="name" value="dev" required maxlength="32" pattern="[A-Za-z0-9\\-]+" autofocus><button>Sign in</button></form>`);
}

export async function finishDevLogin(c: GatewayContext): Promise<Response> {
  if (c.req.header("origin") !== new URL(c.req.url).origin) return jsonResponse({ error: "forbidden_origin" }, 403);
  const form = new URLSearchParams(await c.req.text());
  const name = form.get("name")?.trim().toLowerCase() ?? "";
  const secret = sessionSecret(c);
  if (!DEV_NAME.test(name) || !secret) return jsonResponse({ error: "invalid_name" }, 400);
  await startSession(c, secret, `trust-${name}`, nowOf(c));
  return redirect(c, safeReturnPath(form.get("return_to")));
}
