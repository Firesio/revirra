/**
 * GitHub sign-in for Sponsors. The numeric account id stays in D1; sessions, tokens and
 * public snapshots only ever carry a random `sp-…` sponsor id.
 */

import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import * as z from "zod/mini";
import { nowOf, type GatewayContext } from "../context.ts";
import { sponsors } from "../db/schema.ts";
import { randomToken } from "../util.ts";
import { problemPage, redirect, safeReturnPath } from "./pages.ts";
import { endLoginTrip, readLoginTrip, startLoginTrip, startSession } from "./session.ts";

/** GitHub's API rejects requests without a User-Agent. */
const USER_AGENT = "revirra";

export interface GitHubDeps {
  fetchImpl: (input: string, init: RequestInit) => Promise<Response>;
}

const tokenReply = z.object({ access_token: z.string().check(z.minLength(1)) });
const userReply = z.object({ id: z.number() });

interface GitHubConfig {
  clientId: string;
  clientSecret: string;
  sessionSecret: string;
}

export function readGitHubConfig(env: Env): GitHubConfig | null {
  const { GITHUB_CLIENT_ID: clientId, GITHUB_CLIENT_SECRET: clientSecret, SESSION_SECRET: sessionSecret } = env;
  return clientId && clientSecret && sessionSecret ? { clientId, clientSecret, sessionSecret } : null;
}

export async function startGitHubLogin(c: GatewayContext, config: GitHubConfig): Promise<Response> {
  const state = randomToken(16);
  await startLoginTrip(c, config.sessionSecret, state, safeReturnPath(c.req.query("return_to")), nowOf(c));
  const target = new URL("https://github.com/login/oauth/authorize");
  target.searchParams.set("client_id", config.clientId);
  target.searchParams.set("redirect_uri", `${c.env.PUBLIC_ORIGIN}/auth/github/callback`);
  target.searchParams.set("state", state);
  return redirect(c, target.toString());
}

async function fetchGitHubId(code: string, config: GitHubConfig, deps: GitHubDeps): Promise<number | null> {
  const tokenRes = await deps.fetchImpl("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { accept: "application/json", "content-type": "application/json", "user-agent": USER_AGENT },
    body: JSON.stringify({ client_id: config.clientId, client_secret: config.clientSecret, code }),
  });
  const tokenBody = z.safeParse(tokenReply, await tokenRes.json().catch(() => null));
  if (!tokenBody.success) return null;
  const userRes = await deps.fetchImpl("https://api.github.com/user", {
    method: "GET",
    headers: { accept: "application/vnd.github+json", authorization: `Bearer ${tokenBody.data.access_token}`, "user-agent": USER_AGENT },
  });
  const user = z.safeParse(userReply, await userRes.json().catch(() => null));
  return userRes.ok && user.success ? user.data.id : null;
}

async function sponsorIdFor(env: Env, githubId: number, nowMs: number): Promise<string | null> {
  const candidate = `sp-${crypto.randomUUID().replaceAll("-", "").slice(0, 16)}`;
  const db = drizzle(env.DB);
  await db.insert(sponsors).values({ githubId, sponsorId: candidate, createdAtMs: nowMs }).onConflictDoNothing();
  const row = await db.select({ sponsorId: sponsors.sponsorId }).from(sponsors).where(eq(sponsors.githubId, githubId)).get();
  return row?.sponsorId ?? null;
}

export async function finishGitHubLogin(c: GatewayContext, config: GitHubConfig, deps: GitHubDeps): Promise<Response> {
  const nowMs = nowOf(c);
  const trip = await readLoginTrip(c, config.sessionSecret, nowMs);
  const returnTo = safeReturnPath(trip?.returnTo);
  if (c.req.query("error") !== undefined) return problemPage(c, "Sign-in cancelled", "GitHub did not share your account id, so nothing was connected.", returnTo, 403);
  const code = c.req.query("code");
  if (!trip || !code || trip.state !== c.req.query("state")) {
    return problemPage(c, "Sign-in expired", "This sign-in link is old or was opened in another browser.", returnTo, 400);
  }
  const id = await fetchGitHubId(code, config, deps);
  const sponsorId = id === null ? null : await sponsorIdFor(c.env, id, nowMs);
  if (sponsorId === null) return problemPage(c, "GitHub sign-in failed", "GitHub did not confirm your account. Please try once more.", returnTo, 502);
  await startSession(c, config.sessionSecret, sponsorId, nowMs);
  endLoginTrip(c);
  return redirect(c, returnTo);
}
