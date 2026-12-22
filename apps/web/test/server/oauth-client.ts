/** What an MCP client does against the real gateway: register, authorize with PKCE, exchange. */

import { createExecutionContext } from "cloudflare:test";
import { handleGatewayRequest, type GatewayDeps } from "../../server/gateway.ts";
import { isRecord, parseJson, readString, sha256Base64Url } from "../../server/util.ts";
import { MCP_HEADERS } from "./mcp-cases.ts";

const REDIRECT = "http://127.0.0.1:9999/cb";
const VERIFIER = "pkce_verifier_secret_value_at_least_43_characters_long_012345";
const FORM = { "content-type": "application/x-www-form-urlencoded" };

export type Send = (pathAndQuery: string, init?: RequestInit, deps?: GatewayDeps) => Promise<Response>;

export function gateway(env: Env, origin: string, defaults: GatewayDeps = {}): Send {
  return (pathAndQuery, init, deps = defaults) =>
    handleGatewayRequest(new Request(`${origin}${pathAndQuery}`, init), env, { ctx: createExecutionContext(), ...deps });
}

export async function jsonOf(res: Response): Promise<Record<string, unknown>> {
  const parsed = parseJson(await res.text());
  return isRecord(parsed) ? parsed : {};
}

export const cookieFrom = (res: Response, name: string): string => res.headers.getSetCookie().find((c) => c.startsWith(`${name}=`))?.split(";")[0] ?? "";

/** Loopback only: the name is the sponsor. */
export async function signInLocally(send: Send, origin: string, name: string): Promise<string> {
  const res = await send("/auth/login", { method: "POST", headers: { origin }, body: `name=${name}&return_to=/` });
  return cookieFrom(res, "rvr_session");
}

export function registerClient(send: Send, metadata: Record<string, unknown> = {}): Promise<Response> {
  const body = { client_name: "Claude Code", redirect_uris: [REDIRECT], token_endpoint_auth_method: "none", ...metadata };
  return send("/oauth/register", { method: "POST", body: JSON.stringify(body) });
}

export async function clientIdOf(send: Send, metadata: Record<string, unknown> = {}): Promise<string> {
  return readString(await jsonOf(await registerClient(send, metadata)), "client_id") ?? "";
}

export async function authorizeQuery(clientId: string, extra: Record<string, string> = {}): Promise<URLSearchParams> {
  return new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: REDIRECT,
    code_challenge: await sha256Base64Url(VERIFIER),
    code_challenge_method: "S256",
    state: "xyz",
    ...extra,
  });
}

/** The consent form, sent by the signed-in browser. */
export function decide(send: Send, origin: string, cookie: string, query: URLSearchParams, decision = "approve"): Promise<Response> {
  return send("/oauth/authorize", { method: "POST", headers: { cookie, origin, ...FORM }, body: `${query.toString()}&decision=${decision}` });
}

export function token(send: Send, params: Record<string, string>): Promise<Response> {
  return send("/oauth/token", { method: "POST", headers: FORM, body: new URLSearchParams(params).toString() });
}

export function exchange(send: Send, query: URLSearchParams, redirected: Response, extra: Record<string, string> = {}): Promise<Response> {
  const code = new URL(redirected.headers.get("location") ?? "").searchParams.get("code") ?? "";
  const clientId = query.get("client_id") ?? "";
  const redirectUri = query.get("redirect_uri") ?? "";
  return token(send, { grant_type: "authorization_code", code, client_id: clientId, redirect_uri: redirectUri, code_verifier: VERIFIER, ...extra });
}

export interface Connection {
  clientId: string;
  access: string;
  refresh: string;
}

/** Register, approve as the owner of `cookie`, and exchange the code. */
export async function connect(send: Send, origin: string, cookie: string, metadata: Record<string, unknown> = {}): Promise<Connection> {
  const clientId = await clientIdOf(send, metadata);
  const query = await authorizeQuery(clientId);
  const tokens = await jsonOf(await exchange(send, query, await decide(send, origin, cookie, query)));
  return { clientId, access: readString(tokens, "access_token") ?? "", refresh: readString(tokens, "refresh_token") ?? "" };
}

export function listTools(send: Send, access: string, headers: Record<string, string> = {}): Promise<Response> {
  return send("/mcp", { method: "POST", headers: { ...MCP_HEADERS, authorization: `Bearer ${access}`, ...headers }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) });
}
