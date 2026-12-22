/**
 * GitHub sign-in for Sponsors. The numeric account id stays in D1; sessions, tokens and
 * public snapshots only ever carry a random `sp-…` sponsor id.
 */

import type { Env } from "../cf-types.ts";
import { isRecord, parseJson, randomToken, readNumber, readString } from "../util.ts";
import { problemPage, redirect, safeReturnPath } from "./responses.ts";
import { LOGIN_COOKIE, SESSION_COOKIE, SESSION_TTL_SEC, cookieHeader, openCookie, readCookie, sealCookie } from "./session.ts";

const LOGIN_TTL_SEC = 600;
/** GitHub's API rejects requests without a User-Agent. */
const USER_AGENT = "revirra";

export interface GitHubDeps {
  fetchImpl: (input: string, init: RequestInit) => Promise<Response>;
  nowMs: number;
}

interface GitHubConfig {
  clientId: string;
  clientSecret: string;
  sessionSecret: string;
}

export function readGitHubConfig(env: Env): GitHubConfig | null {
  const { GITHUB_CLIENT_ID: clientId, GITHUB_CLIENT_SECRET: clientSecret, SESSION_SECRET: sessionSecret } = env;
  return clientId && clientSecret && sessionSecret ? { clientId, clientSecret, sessionSecret } : null;
}

export async function startGitHubLogin(url: URL, env: Env, config: GitHubConfig, nowMs: number): Promise<Response> {
  const state = randomToken(16);
  const returnTo = safeReturnPath(url.searchParams.get("return_to"));
  const sealed = await sealCookie(config.sessionSecret, { p: "login", s: state, r: returnTo, exp: nowMs + LOGIN_TTL_SEC * 1000 });
  const target = new URL("https://github.com/login/oauth/authorize");
  target.searchParams.set("client_id", config.clientId);
  target.searchParams.set("redirect_uri", `${env.PUBLIC_ORIGIN}/auth/github/callback`);
  target.searchParams.set("state", state);
  return redirect(target.toString(), [cookieHeader(LOGIN_COOKIE, sealed, LOGIN_TTL_SEC, env.PUBLIC_ORIGIN)]);
}

async function fetchGitHubId(code: string, config: GitHubConfig, deps: GitHubDeps): Promise<number | null> {
  const tokenRes = await deps.fetchImpl("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { accept: "application/json", "content-type": "application/json", "user-agent": USER_AGENT },
    body: JSON.stringify({ client_id: config.clientId, client_secret: config.clientSecret, code }),
  });
  const tokenBody = parseJson(await tokenRes.text());
  const token = isRecord(tokenBody) ? readString(tokenBody, "access_token") : undefined;
  if (!token) return null;
  const userRes = await deps.fetchImpl("https://api.github.com/user", {
    method: "GET",
    headers: { accept: "application/vnd.github+json", authorization: `Bearer ${token}`, "user-agent": USER_AGENT },
  });
  const user = parseJson(await userRes.text());
  return userRes.ok && isRecord(user) ? (readNumber(user, "id") ?? null) : null;
}

async function sponsorIdFor(env: Env, githubId: number, nowMs: number): Promise<string | null> {
  const candidate = `sp-${crypto.randomUUID().replaceAll("-", "").slice(0, 16)}`;
  await env.DB.prepare("INSERT OR IGNORE INTO sponsors (github_id, sponsor_id, created_at_ms) VALUES (?, ?, ?)")
    .bind(githubId, candidate, nowMs)
    .run();
  const row = await env.DB.prepare("SELECT sponsor_id FROM sponsors WHERE github_id = ?").bind(githubId).first();
  return row ? (readString(row, "sponsor_id") ?? null) : null;
}

export async function finishGitHubLogin(request: Request, url: URL, env: Env, config: GitHubConfig, deps: GitHubDeps): Promise<Response> {
  const sealed = readCookie(request, LOGIN_COOKIE);
  const login = sealed ? await openCookie(config.sessionSecret, sealed, "login", deps.nowMs) : null;
  const returnTo = safeReturnPath(login ? (readString(login, "r") ?? null) : null);
  if (url.searchParams.has("error")) return problemPage("Sign-in cancelled", "GitHub did not share your account id, so nothing was connected.", returnTo, 403);
  const code = url.searchParams.get("code");
  if (!login || !code || readString(login, "s") !== url.searchParams.get("state")) {
    return problemPage("Sign-in expired", "This sign-in link is old or was opened in another browser.", returnTo, 400);
  }
  const id = await fetchGitHubId(code, config, deps);
  const sponsorId = id === null ? null : await sponsorIdFor(env, id, deps.nowMs);
  if (sponsorId === null) return problemPage("GitHub sign-in failed", "GitHub did not confirm your account. Please try once more.", returnTo, 502);
  const session = await sealCookie(config.sessionSecret, { p: "session", sub: sponsorId, exp: deps.nowMs + SESSION_TTL_SEC * 1000 });
  return redirect(returnTo, [
    cookieHeader(SESSION_COOKIE, session, SESSION_TTL_SEC, env.PUBLIC_ORIGIN),
    cookieHeader(LOGIN_COOKIE, "", 0, env.PUBLIC_ORIGIN),
  ]);
}
