import { expect, test } from "vitest";
import { sponsorOfToken } from "../../server/auth/provider.ts";
import type { GatewayDeps } from "../../server/gateway.ts";
import { readString } from "../../server/util.ts";
import * as client from "./oauth-client.ts";
import { createTestEnv } from "./test-env.ts";

const ORIGIN = "https://revirra.org";

const fakeGitHub: GatewayDeps = {
  fetchImpl: async (input) =>
    Response.json(input.endsWith("/access_token") ? { access_token: "gho_test" } : { id: 4242, login: "octo" }),
};

async function setup() {
  const env = await createTestEnv({ GITHUB_CLIENT_ID: "test-client", GITHUB_CLIENT_SECRET: "test-client-secret", SESSION_SECRET: "test-session-secret" });
  return { env, send: client.gateway(env, ORIGIN, fakeGitHub) };
}

async function signIn(send: client.Send, returnTo: string): Promise<{ session: string; location: string }> {
  const start = await send(`/auth/login?return_to=${encodeURIComponent(returnTo)}`);
  const state = new URL(start.headers.get("location") ?? "").searchParams.get("state") ?? "";
  const done = await send(`/auth/github/callback?code=abc&state=${state}`, { headers: { cookie: client.cookieFrom(start, "rvr_login") } });
  return { session: client.cookieFrom(done, "rvr_session"), location: done.headers.get("location") ?? "" };
}

test("an MCP client gets a sponsor token after GitHub sign-in and explicit approval", async () => {
  const { send, env } = await setup();
  const query = await client.authorizeQuery(await client.clientIdOf(send));
  const path = `/oauth/authorize?${query.toString()}`;
  const anonymous = await send(path);
  expect(anonymous.headers.get("location")).toContain("/auth/login?return_to=");

  const { session, location } = await signIn(send, path);
  expect(location).toBe(path);
  const consent = await send(location, { headers: { cookie: session } });
  expect(await consent.text()).toContain("Connect Claude Code?");

  expect((await client.decide(send, "https://evil.example", session, query)).status).toBe(403);
  const approved = await client.decide(send, ORIGIN, session, query);
  expect(new URL(approved.headers.get("location") ?? "").searchParams.get("state")).toBe("xyz");

  const tokens = await client.jsonOf(await client.exchange(send, query, approved));
  const sponsorId = await sponsorOfToken(env, readString(tokens, "access_token") ?? "");
  expect(sponsorId).toMatch(/^sp-[0-9a-f]{16}$/);
  const again = await signIn(send, "/");
  const me = await send("/api/sponsor/me", { headers: { cookie: again.session } });
  expect(await me.json()).toMatchObject({ sponsor_id: sponsorId });
});

test("sign-in rejects forged sessions, foreign return paths and script redirect URIs", async () => {
  const { send } = await setup();
  const forged = await send("/api/sponsor/deploy", { method: "POST", headers: { cookie: "rvr_session=%7B%7D.bad", origin: ORIGIN }, body: "{}" });
  expect(forged.status).toBe(401);
  const { location } = await signIn(send, "//evil.example/steal");
  expect(location).toBe("/");
  const reg = await client.registerClient(send, { redirect_uris: ["javascript:alert(1)"] });
  expect(reg.status).toBe(400);
});

test("a cancelled or expired GitHub sign-in shows a page with the way back", async () => {
  const { send } = await setup();
  const start = await send(`/auth/login?return_to=${encodeURIComponent("/oauth/authorize?client_id=c1")}`);
  const denied = await send("/auth/github/callback?error=access_denied&state=x", { headers: { cookie: client.cookieFrom(start, "rvr_login") } });
  expect(denied.status).toBe(403);
  const page = await denied.text();
  expect(page).toContain("Sign-in cancelled");
  expect(page).toContain(encodeURIComponent("/oauth/authorize?client_id=c1"));
  expect((await send("/auth/github/callback?code=abc&state=stale")).headers.get("content-type")).toContain("text/html");
});

test("the name-only sign-in exists on loopback alone", async () => {
  const { send } = await setup();
  const res = await send("/auth/login", { method: "POST", headers: { origin: ORIGIN }, body: "name=intruder" });
  expect(res.status).toBe(404);
  expect(res.headers.getSetCookie()).toEqual([]);
});
