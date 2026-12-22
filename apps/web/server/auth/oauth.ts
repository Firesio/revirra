/**
 * MCP OAuth 2.1 server (DCR, mandatory PKCE S256, `iss` & `resource`, single-use
 * `UPDATE ... RETURNING` code/refresh claiming, reuse revokes entire grant,
 * `Cache-Control: no-store`). A token stands for one sponsor, never a single chassis.
 */

import type { D1DatabaseLike, JsonRecord } from "../cf-types.ts";
import { isRecord, jsonResponse, parseJson, randomToken, readNumber, readString, readStringArray, sha256Base64Url, sha256Hex } from "../util.ts";
import { purgeDeadOAuthRows, revokeGrant } from "./connected-agents.ts";

const NO_STORE_HEADERS = { "cache-control": "no-store", pragma: "no-cache" } as const;
const CODE_TTL_MS = 300_000;
const ACCESS_TTL_MS = 3_600_000;
const REFRESH_TTL_MS = 30 * 86_400_000;
const SCOPE = "node:operate";
const MAX_CLIENT_NAME_CHARS = 60;
const MAX_REDIRECT_URIS = 10;
const MAX_REDIRECT_URI_CHARS = 2000;

export interface VerifiedAuth {
  sponsor_id: string;
  scope: string;
  resource: string;
}

function oauthError(error: string, description: string, status = 400): Response {
  return jsonResponse({ error, error_description: description }, status, NO_STORE_HEADERS);
}

const BLOCKED_SCHEMES = new Set(["javascript:", "data:", "file:", "vbscript:", "blob:"]);
const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

function isSafeRedirectUri(raw: string): boolean {
  if (raw.length > MAX_REDIRECT_URI_CHARS || !URL.canParse(raw)) return false;
  const url = new URL(raw);
  if (url.protocol === "http:") return LOOPBACK_HOSTS.has(url.hostname);
  return !BLOCKED_SCHEMES.has(url.protocol);
}

export class OAuthServer {
  private readonly db: D1DatabaseLike;
  private readonly publicOrigin: string;
  private readonly now: () => number;

  constructor(db: D1DatabaseLike, publicOrigin: string, now: () => number = () => Date.now()) {
    this.db = db;
    this.publicOrigin = publicOrigin.replace(/\/+$/, "");
    this.now = now;
  }

  get mcpResourceUrl(): string {
    return `${this.publicOrigin}/mcp`;
  }

  protectedResourceMetadata(): Response {
    return jsonResponse({
      resource: this.mcpResourceUrl,
      authorization_servers: [this.publicOrigin],
      bearer_methods_supported: ["header"],
      scopes_supported: [SCOPE],
    });
  }

  authorizationServerMetadata(): Response {
    return jsonResponse({
      issuer: this.publicOrigin,
      authorization_endpoint: `${this.publicOrigin}/oauth/authorize`,
      token_endpoint: `${this.publicOrigin}/oauth/token`,
      registration_endpoint: `${this.publicOrigin}/oauth/register`,
      response_types_supported: ["code"],
      grant_types_supported: ["authorization_code", "refresh_token"],
      code_challenge_methods_supported: ["S256"],
      token_endpoint_auth_methods_supported: ["none"],
      authorization_response_iss_parameter_supported: true,
    });
  }

  async registerClient(bodyText: string): Promise<Response> {
    const parsed = parseJson(bodyText);
    if (!isRecord(parsed)) {
      return oauthError("invalid_client_metadata", "body must be JSON object");
    }
    const clientName = (readString(parsed, "client_name") ?? "").replace(/[\p{C}\s]+/gu, " ").trim().slice(0, MAX_CLIENT_NAME_CHARS) || "MCP Client";
    const redirectUris = readStringArray(parsed, "redirect_uris");
    if (!redirectUris || redirectUris.length === 0 || redirectUris.length > MAX_REDIRECT_URIS || !redirectUris.every(isSafeRedirectUri)) {
      return oauthError("invalid_redirect_uri", "redirect_uris must be https, loopback http, or an app scheme");
    }
    const clientId = `rvr_cli_${randomToken(12)}`;
    await this.db
      .prepare(
        "INSERT INTO oauth_clients (client_id, client_name, redirect_uris_json, grant_types_json, token_endpoint_auth_method, created_at_ms) VALUES (?, ?, ?, ?, ?, ?)",
      )
      .bind(clientId, clientName, JSON.stringify(redirectUris), JSON.stringify(["authorization_code", "refresh_token"]), "none", this.now())
      .run();
    return jsonResponse(
      { client_id: clientId, client_name: clientName, redirect_uris: redirectUris, grant_types: ["authorization_code", "refresh_token"], token_endpoint_auth_method: "none" },
      201,
      NO_STORE_HEADERS,
    );
  }

  async clientName(clientId: string): Promise<string> {
    const row = await this.db.prepare("SELECT client_name FROM oauth_clients WHERE client_id = ?").bind(clientId).first();
    return (row ? readString(row, "client_name") : undefined) ?? "MCP Client";
  }

  async validateAuthCodeRequest(input: {
    clientId: string;
    redirectUri: string;
    codeChallenge: string;
    codeChallengeMethod: string;
    resource: string;
  }): Promise<Response | null> {
    if (input.codeChallengeMethod !== "S256" || input.codeChallenge.length < 43) {
      return oauthError("invalid_request", "PKCE S256 code_challenge is required");
    }
    if (input.resource !== this.mcpResourceUrl) {
      return oauthError("invalid_target", "resource mismatch");
    }
    const client = await this.db
      .prepare("SELECT client_id, redirect_uris_json FROM oauth_clients WHERE client_id = ?")
      .bind(input.clientId)
      .first();
    const urisJson = client ? readString(client, "redirect_uris_json") : undefined;
    if (!urisJson) {
      return oauthError("invalid_client", "unknown client_id");
    }
    const allowedUris = parseJson(urisJson);
    if (!Array.isArray(allowedUris) || !allowedUris.includes(input.redirectUri)) {
      return oauthError("invalid_redirect_uri", "redirect_uri not registered");
    }
    return null;
  }

  async createAuthorizationCode(input: {
    clientId: string;
    redirectUri: string;
    codeChallenge: string;
    codeChallengeMethod: string;
    resource: string;
    sponsorId: string;
  }): Promise<{ ok: true; code: string; redirectTo: string } | { ok: false; response: Response }> {
    const errorResponse = await this.validateAuthCodeRequest(input);
    if (errorResponse) {
      return { ok: false, response: errorResponse };
    }
    const nowMs = this.now();
    await purgeDeadOAuthRows(this.db, nowMs);
    const grantId = `gr_${randomToken(12)}`;
    const code = randomToken(24);
    const codeHash = await sha256Hex(code);
    await this.db.batch([
      this.db
        .prepare(
          "INSERT INTO oauth_grants (grant_id, client_id, sponsor_id, scope, resource, revoked_at_ms, created_at_ms) VALUES (?, ?, ?, ?, ?, NULL, ?)",
        )
        .bind(grantId, input.clientId, input.sponsorId, SCOPE, input.resource, nowMs),
      this.db
        .prepare(
          "INSERT INTO oauth_codes (code_hash, grant_id, client_id, redirect_uri, code_challenge, code_challenge_method, resource, expires_at_ms, used_at_ms) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)",
        )
        .bind(codeHash, grantId, input.clientId, input.redirectUri, input.codeChallenge, "S256", input.resource, nowMs + CODE_TTL_MS),
    ]);
    const redirect = new URL(input.redirectUri);
    redirect.searchParams.set("code", code);
    redirect.searchParams.set("iss", this.publicOrigin);
    return { ok: true, code, redirectTo: redirect.toString() };
  }

  async handleTokenRequest(params: URLSearchParams): Promise<Response> {
    const grantType = params.get("grant_type");
    if (grantType === "authorization_code") {
      return this.exchangeAuthCode(params);
    }
    if (grantType === "refresh_token") {
      return this.exchangeRefreshToken(params);
    }
    return oauthError("unsupported_grant_type", "use authorization_code or refresh_token");
  }

  private async exchangeAuthCode(params: URLSearchParams): Promise<Response> {
    const code = params.get("code") ?? "";
    const clientId = params.get("client_id") ?? "";
    const redirectUri = params.get("redirect_uri") ?? "";
    const verifier = params.get("code_verifier") ?? "";
    const resource = params.get("resource") ?? this.mcpResourceUrl;
    if (!code || !clientId || !redirectUri || !verifier) {
      return oauthError("invalid_request", "missing code, client_id, redirect_uri, or code_verifier");
    }
    const codeHash = await sha256Hex(code);
    const nowMs = this.now();
    const claimed = await this.db
      .prepare(
        "UPDATE oauth_codes SET used_at_ms = ? WHERE code_hash = ? AND used_at_ms IS NULL RETURNING grant_id, client_id, redirect_uri, code_challenge, code_challenge_method, resource, expires_at_ms",
      )
      .bind(nowMs, codeHash)
      .first();
    if (!claimed) {
      const existing = await this.db.prepare("SELECT grant_id FROM oauth_codes WHERE code_hash = ?").bind(codeHash).first();
      const existingGrant = existing ? readString(existing, "grant_id") : undefined;
      if (existingGrant) {
        await revokeGrant(this.db, existingGrant, nowMs);
      }
      return oauthError("invalid_grant", "authorization code invalid or already used");
    }
    const grantId = readString(claimed, "grant_id") ?? "";
    const valid = await this.verifyClaimedCode(claimed, clientId, redirectUri, verifier, resource, nowMs);
    if (!valid) {
      await revokeGrant(this.db, grantId, nowMs);
      return oauthError("invalid_grant", "code verification failed");
    }
    return this.issueTokensForGrant(grantId);
  }

  private async verifyClaimedCode(
    row: JsonRecord,
    clientId: string,
    redirectUri: string,
    verifier: string,
    resource: string,
    nowMs: number,
  ): Promise<boolean> {
    const expires = readNumber(row, "expires_at_ms") ?? 0;
    if (expires < nowMs || readString(row, "client_id") !== clientId || readString(row, "redirect_uri") !== redirectUri) {
      return false;
    }
    if (readString(row, "resource") !== resource || readString(row, "code_challenge_method") !== "S256") {
      return false;
    }
    const computed = await sha256Base64Url(verifier);
    return computed === readString(row, "code_challenge");
  }

  private async exchangeRefreshToken(params: URLSearchParams): Promise<Response> {
    const refreshToken = params.get("refresh_token") ?? "";
    const clientId = params.get("client_id") ?? "";
    if (!refreshToken || !clientId) {
      return oauthError("invalid_request", "missing refresh_token or client_id");
    }
    const tokenHash = await sha256Hex(refreshToken);
    const nowMs = this.now();
    const claimed = await this.db
      .prepare(
        "UPDATE oauth_refresh_tokens SET used_at_ms = ? WHERE token_hash = ? AND used_at_ms IS NULL AND revoked_at_ms IS NULL RETURNING grant_id, client_id, expires_at_ms",
      )
      .bind(nowMs, tokenHash)
      .first();
    if (!claimed) {
      const reused = await this.db.prepare("SELECT grant_id FROM oauth_refresh_tokens WHERE token_hash = ?").bind(tokenHash).first();
      const reusedGrant = reused ? readString(reused, "grant_id") : undefined;
      if (reusedGrant) {
        await revokeGrant(this.db, reusedGrant, nowMs);
      }
      return oauthError("invalid_grant", "refresh token invalid or reused");
    }
    const grantId = readString(claimed, "grant_id") ?? "";
    const expires = readNumber(claimed, "expires_at_ms") ?? 0;
    if (readString(claimed, "client_id") !== clientId || expires < nowMs) {
      await revokeGrant(this.db, grantId, nowMs);
      return oauthError("invalid_grant", "refresh token expired or client mismatch");
    }
    return this.issueTokensForGrant(grantId);
  }

  private async issueTokensForGrant(grantId: string): Promise<Response> {
    const grant = await this.db
      .prepare("SELECT grant_id, client_id, sponsor_id, scope, resource, revoked_at_ms FROM oauth_grants WHERE grant_id = ?")
      .bind(grantId)
      .first();
    if (!grant || grant["revoked_at_ms"] !== null) {
      return oauthError("invalid_grant", "grant revoked");
    }
    const nowMs = this.now();
    const accessToken = `rvr_oa_${randomToken(24)}`;
    const refreshToken = `rvr_rt_${randomToken(24)}`;
    const scope = readString(grant, "scope") ?? SCOPE;
    await this.db.batch([
      this.db.prepare("DELETE FROM access_tokens WHERE grant_id = ? AND expires_at_ms < ?").bind(grantId, nowMs),
      this.db.prepare("DELETE FROM oauth_refresh_tokens WHERE grant_id = ? AND expires_at_ms < ?").bind(grantId, nowMs),
      this.db
        .prepare(
          "INSERT INTO access_tokens (token_hash, grant_id, sponsor_id, scope, resource, expires_at_ms, revoked_at_ms, created_at_ms) VALUES (?, ?, ?, ?, ?, ?, NULL, ?)",
        )
        .bind(await sha256Hex(accessToken), grantId, readString(grant, "sponsor_id") ?? "", scope, readString(grant, "resource") ?? this.mcpResourceUrl, nowMs + ACCESS_TTL_MS, nowMs),
      this.db
        .prepare(
          "INSERT INTO oauth_refresh_tokens (token_hash, grant_id, client_id, expires_at_ms, used_at_ms, revoked_at_ms) VALUES (?, ?, ?, ?, NULL, NULL)",
        )
        .bind(await sha256Hex(refreshToken), grantId, readString(grant, "client_id") ?? "", nowMs + REFRESH_TTL_MS),
    ]);
    return jsonResponse(
      { access_token: accessToken, token_type: "Bearer", expires_in: Math.floor(ACCESS_TTL_MS / 1000), refresh_token: refreshToken, scope },
      200,
      NO_STORE_HEADERS,
    );
  }

  async verifyBearerToken(authHeader: string | null): Promise<VerifiedAuth | null> {
    const raw = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    if (!raw.startsWith("rvr_oa_")) {
      return null;
    }
    const row = await this.db
      .prepare("SELECT sponsor_id, scope, resource, expires_at_ms, revoked_at_ms FROM access_tokens WHERE token_hash = ?")
      .bind(await sha256Hex(raw))
      .first();
    if (!row || row["revoked_at_ms"] !== null || (readNumber(row, "expires_at_ms") ?? 0) < this.now()) {
      return null;
    }
    const sponsorId = readString(row, "sponsor_id");
    const scope = readString(row, "scope");
    const resource = readString(row, "resource");
    return sponsorId && scope && resource ? { sponsor_id: sponsorId, scope, resource } : null;
  }
}
