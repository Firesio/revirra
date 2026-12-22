/**
 * The OAuth 2.1 authorization server of `/mcp`, the one way in. `workers-oauth-provider` keeps
 * clients, grants and tokens in `OAUTH_KV`: registration (DCR and client metadata documents),
 * PKCE S256, rotating refresh tokens and revocation are its work, consent is ours.
 */

import { OAuthAuthorizationServer, type OAuthHelpers } from "@cloudflare/workers-oauth-provider";

export const SCOPE = "node:operate";
/** Long, because every refresh writes KV and the free plan allows 1,000 writes a day. */
export const ACCESS_TTL_S = 8 * 3600;
/** A grant nobody refreshes for this long is gone. */
const REFRESH_IDLE_TTL_S = 30 * 86_400;
/** A registration no token request has used for this long is gone. */
const CLIENT_TTL_S = 90 * 86_400;

const originOf = (env: Env): string => env.PUBLIC_ORIGIN.replace(/\/+$/, "");

const mcpResource = (env: Env): string => `${originOf(env)}/mcp`;

export function authorizationServer(env: Env): OAuthAuthorizationServer<Env> {
  return new OAuthAuthorizationServer<Env>({
    issuer: originOf(env),
    resources: [mcpResource(env)],
    authorizeEndpoint: "/oauth/authorize",
    tokenEndpoint: "/oauth/token",
    clientRegistrationEndpoint: "/oauth/register",
    scopesSupported: [SCOPE],
    accessTokenTTL: ACCESS_TTL_S,
    refreshTokenTTL: REFRESH_IDLE_TTL_S,
    refreshTokenIdleTTL: REFRESH_IDLE_TTL_S,
    clientRegistrationTTL: CLIENT_TTL_S,
    clientIdMetadataDocumentEnabled: true,
    // Editors come back to their own scheme (`cursor://…`), as RFC 8252 allows.
    allowPrivateUseRedirectUris: true,
  });
}

export const oauthApi = (env: Env): OAuthHelpers => authorizationServer(env).getOAuthApi(env);

/** RFC 9728: what `/mcp` is and who issues its tokens. */
export function resourceMetadata(env: Env) {
  return {
    resource: mcpResource(env),
    authorization_servers: [originOf(env)],
    bearer_methods_supported: ["header"],
    scopes_supported: [SCOPE],
  };
}

/** The `www-authenticate` of a refused `/mcp` call, which is where a client starts discovery. */
export function bearerChallenge(env: Env, tokenRefused: boolean): string {
  const metadata = `${originOf(env)}/.well-known/oauth-protected-resource/mcp`;
  return `Bearer resource_metadata="${metadata}", scope="${SCOPE}"${tokenRefused ? ', error="invalid_token"' : ""}`;
}

/**
 * The sponsor a token stands for, or `null`. Two KV reads and no write. The second one, of the
 * grant itself, refuses a token whose grant was disconnected even when the listing that
 * revocation deletes tokens by had not caught up with it.
 */
export async function sponsorOfToken(env: Env, token: string): Promise<string | null> {
  const auth = await authorizationServer(env).validateToken(mcpResource(env), token, env);
  if (!auth) return null;
  const grant = await env.OAUTH_KV.get(`grant:${auth.userId}:${token.split(":")[1] ?? ""}`);
  return grant === null ? null : auth.userId;
}

/** KV expires records by itself; this removes what a half-finished revocation left behind. */
export async function purgeDeadGrants(env: Env): Promise<void> {
  const cursorKey = "purge-cursor";
  const cursor = (await env.OAUTH_KV.get(cursorKey)) ?? undefined;
  const result = await authorizationServer(env).purgeExpiredData(env, cursor ? { cursor } : {});
  if (result.cursor) await env.OAUTH_KV.put(cursorKey, result.cursor);
  else if (cursor) await env.OAUTH_KV.delete(cursorKey);
}
