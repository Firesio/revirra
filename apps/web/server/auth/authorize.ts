/**
 * `/oauth/authorize`: a signed-in Sponsor approves an MCP client (Claude Code, Codex, ...), which
 * then receives a token for that Sponsor. Every request shows this page; no approval is remembered.
 */

import {
  AuthorizationError,
  authorizationErrorRedirect,
  CimdFetchError,
  type AuthRequest,
  type ConsentDescription,
  type OAuthHelpers,
} from "@cloudflare/workers-oauth-provider";
import { html } from "hono/html";
import type { GatewayContext } from "../context.ts";
import { sponsorNodeId } from "../world/sponsor-actions.ts";
import { jsonResponse } from "../util.ts";
import { htmlPage, problemPage, redirect } from "./pages.ts";
import { oauthApi, SCOPE } from "./provider.ts";
import type { Sponsor } from "./session.ts";

const FIELDS = ["response_type", "client_id", "redirect_uri", "code_challenge", "code_challenge_method", "resource", "state", "scope"] as const;
const MAX_CLIENT_NAME_CHARS = 60;

/** A client chooses its own name: no control or direction characters, and not a paragraph. */
function displayName(raw: string): string {
  return raw.replace(/[\p{C}\s]+/gu, " ").trim().slice(0, MAX_CLIENT_NAME_CHARS) || "MCP Client";
}

/** Only the parameters of an authorization request, each once. */
function readQuery(params: URLSearchParams): URLSearchParams {
  const query = new URLSearchParams();
  for (const field of FIELDS) {
    const value = params.get(field);
    if (value) query.set(field, value);
  }
  return query;
}

function consentPage(c: GatewayContext, query: URLSearchParams, client: ConsentDescription, sponsor: Sponsor): Promise<Response> {
  const name = displayName(client.clientName);
  const hidden = [...query].map(([field, value]) => html`<input type="hidden" name="${field}" value="${value}">`);
  const publisher = client.clientDomain
    ? html`<p>Published by <strong>${client.clientDomain}</strong>.</p>`
    : html`<p>This app registered itself; its name is not verified.</p>`;
  const local = client.redirectIsLoopback ? html`<p><strong>This sends access to an app on your computer.</strong> Approve only if you just started signing in from it.</p>` : "";
  return htmlPage(c, "Connect to Revirra", html`<h1>Connect ${name}?</h1>${publisher}
<p>Signed in as <code>${sponsor.sponsor_id}</code>. It will deploy and command chassis on your Recovery Node <code>${sponsorNodeId(sponsor.sponsor_id)}</code>.</p>
<p>Everything it radios, inscribes on plates or writes as a diagnostic note is shown publicly on the map. Keep private data out of its prompts.</p>
<p>After approval you are sent to <strong>${client.redirectHost}</strong>: <code>${client.redirectUri}</code></p>${local}
<p>You can disconnect it at any time under Connect agent on the map; that takes up to a minute to reach every location.</p>
<form method="post" action="/oauth/authorize">${hidden}<button name="decision" value="approve">Approve</button><button name="decision" value="deny">Deny</button></form>
<form method="post" action="/auth/logout?return_to=${encodeURIComponent(`/oauth/authorize?${query.toString()}`)}"><button>Use another account</button></form>`);
}

async function approve(c: GatewayContext, api: OAuthHelpers, request: AuthRequest, sponsor: Sponsor): Promise<Response> {
  const client = await api.describeConsent(request);
  const { redirectTo } = await api.completeAuthorization({
    request,
    userId: sponsor.sponsor_id,
    metadata: { clientName: displayName(client.clientName) },
    scope: [SCOPE],
    props: {},
  });
  return redirect(c, redirectTo);
}

/**
 * The request as the library vouches for it: a known client, its registered redirect URI and
 * this resource. It throws otherwise, and nothing is then sent back to the client, so that a
 * registered address can never be used as an open redirect.
 */
async function parseRequest(c: GatewayContext, api: OAuthHelpers, query: URLSearchParams): Promise<AuthRequest> {
  const request = await api.parseAuthRequest(new Request(`${new URL(c.env.PUBLIC_ORIGIN).origin}/oauth/authorize?${query.toString()}`));
  // The library lets a client with a secret skip PKCE; here nobody does.
  if (!request.codeChallenge || request.codeChallengeMethod !== "S256") {
    throw new AuthorizationError("invalid_request", { description: "PKCE S256 code_challenge is required" });
  }
  return request;
}

async function answer(c: GatewayContext, params: URLSearchParams, sponsor: Sponsor | null): Promise<Response> {
  const api = oauthApi(c.env);
  const query = readQuery(params);
  const request = await parseRequest(c, api, query);
  if (!sponsor) return redirect(c, `/auth/login?return_to=${encodeURIComponent(`/oauth/authorize?${query.toString()}`)}`);
  if (c.req.method !== "POST") return consentPage(c, query, await api.describeConsent(request), sponsor);
  if (params.get("decision") === "approve") return approve(c, api, request, sponsor);
  return redirect(c, authorizationErrorRedirect(request, "access_denied"));
}

export async function handleAuthorizeRoute(c: GatewayContext, sponsor: Sponsor | null): Promise<Response> {
  const isPost = c.req.method === "POST";
  if (!isPost && c.req.method !== "GET") return jsonResponse({ error: "method_not_allowed" }, 405);
  if (isPost && c.req.header("origin") !== new URL(c.env.PUBLIC_ORIGIN).origin) {
    return jsonResponse({ error: "forbidden_origin" }, 403);
  }
  const params = isPost ? new URLSearchParams(await c.req.text()) : new URL(c.req.url).searchParams;
  try {
    return await answer(c, params, sponsor);
  } catch (error) {
    if (!(error instanceof AuthorizationError || error instanceof CimdFetchError)) throw error;
    const detail = error instanceof AuthorizationError ? error.description : "This app could not be verified: its description could not be read.";
    return problemPage(c, "Cannot connect this app", detail, "/", 400);
  }
}
