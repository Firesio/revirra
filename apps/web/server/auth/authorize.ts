/**
 * `/oauth/authorize`: a signed-in Sponsor approves an MCP client (Claude Code, Codex, ...),
 * which then receives a token for that Sponsor (deploy and command their own chassis).
 */

import { html } from "hono/html";
import type { GatewayContext } from "../context.ts";
import { sponsorNodeId } from "../world/sponsor-actions.ts";
import { jsonResponse } from "../util.ts";
import type { OAuthServer } from "./oauth.ts";
import { htmlPage, redirect } from "./pages.ts";
import type { Sponsor } from "./session.ts";

const FIELDS = ["response_type", "client_id", "redirect_uri", "code_challenge", "code_challenge_method", "resource", "state", "scope"] as const;

type Query = Record<(typeof FIELDS)[number], string>;

function readQuery(params: URLSearchParams, oauth: OAuthServer): Query {
  const read = (key: string) => params.get(key) ?? "";
  return {
    response_type: read("response_type"),
    client_id: read("client_id"),
    redirect_uri: read("redirect_uri"),
    code_challenge: read("code_challenge"),
    code_challenge_method: read("code_challenge_method"),
    resource: read("resource") || oauth.mcpResourceUrl,
    state: read("state"),
    scope: read("scope"),
  };
}

function toCodeRequest(query: Query) {
  return {
    clientId: query.client_id,
    redirectUri: query.redirect_uri,
    codeChallenge: query.code_challenge,
    codeChallengeMethod: query.code_challenge_method,
    resource: query.resource,
  };
}

function consentPage(c: GatewayContext, query: Query, clientName: string, sponsor: Sponsor): Promise<Response> {
  const hidden = FIELDS.map((f) => html`<input type="hidden" name="${f}" value="${query[f]}">`);
  const again = `/oauth/authorize?${new URLSearchParams(query).toString()}`;
  return htmlPage(c, "Connect to Revirra", html`<h1>Connect ${clientName}?</h1>
<p>Signed in as <code>${sponsor.sponsor_id}</code>. It will deploy and command chassis on your Recovery Node <code>${sponsorNodeId(sponsor.sponsor_id)}</code>.</p>
<p>Everything it radios, inscribes on plates or writes as a diagnostic note is shown publicly on the map. Keep private data out of its prompts.</p>
<p>You can disconnect it at any time under Connect agent on the map. After approval you are sent to <code>${query.redirect_uri}</code></p>
<form method="post" action="/oauth/authorize">${hidden}<button name="decision" value="approve">Approve</button><button name="decision" value="deny">Deny</button></form>
<form method="post" action="/auth/logout?return_to=${encodeURIComponent(again)}"><button>Use another account</button></form>`);
}

function redirectBack(c: GatewayContext, target: string, state: string): Response {
  const location = new URL(target);
  if (state) location.searchParams.set("state", state);
  return redirect(c, location.toString());
}

async function decide(c: GatewayContext, query: Query, approved: boolean, sponsor: Sponsor, oauth: OAuthServer): Promise<Response> {
  if (!approved) {
    const denied = new URL(query.redirect_uri);
    denied.searchParams.set("error", "access_denied");
    return redirectBack(c, denied.toString(), query.state);
  }
  const issued = await oauth.createAuthorizationCode({ ...toCodeRequest(query), sponsorId: sponsor.sponsor_id });
  return issued.ok ? redirectBack(c, issued.redirectTo, query.state) : issued.response;
}

export async function handleAuthorizeRoute(c: GatewayContext, oauth: OAuthServer, sponsor: Sponsor | null): Promise<Response> {
  const isPost = c.req.method === "POST";
  if (!isPost && c.req.method !== "GET") return jsonResponse({ error: "method_not_allowed" }, 405);
  if (isPost && c.req.header("origin") !== new URL(c.env.PUBLIC_ORIGIN).origin) {
    return jsonResponse({ error: "forbidden_origin" }, 403);
  }
  const url = new URL(c.req.url);
  const params = isPost ? new URLSearchParams(await c.req.text()) : url.searchParams;
  const query = readQuery(params, oauth);
  if (query.response_type !== "code") return jsonResponse({ error: "unsupported_response_type" }, 400);
  const invalid = await oauth.validateAuthCodeRequest(toCodeRequest(query));
  if (invalid) return invalid;
  if (!sponsor) {
    const returnTo = `${url.pathname}?${params.toString()}`;
    return redirect(c, `/auth/login?return_to=${encodeURIComponent(returnTo)}`);
  }
  if (isPost) return decide(c, query, params.get("decision") === "approve", sponsor, oauth);
  return consentPage(c, query, await oauth.clientName(query.client_id), sponsor);
}
