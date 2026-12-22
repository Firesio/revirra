import { expect, test } from "vitest";
import { resolveSponsor } from "../src/auth/identity.ts";
import { OAuthServer } from "../src/auth/oauth.ts";
import { handleGatewayRequest, type GatewayDeps } from "../src/gateway.ts";
import { isRecord, parseJson, readString, sha256Base64Url } from "../src/util.ts";
import { createFakeEnv } from "./fakes.ts";
import { MIGRATION_SQL } from "./world-fixtures.ts";

const ORIGIN = "https://revirra.org";
const REDIRECT = "http://127.0.0.1:9999/cb";
const VERIFIER = "pkce_verifier_secret_value_at_least_43_characters_long_012345";

const fakeGitHub: GatewayDeps = {
  fetchImpl: async (input) =>
    Response.json(input.endsWith("/access_token") ? { access_token: "gho_test" } : { id: 4242, login: "octo" }),
};

function setup() {
  const fake = createFakeEnv({ GITHUB_CLIENT_ID: "test-client", GITHUB_CLIENT_SECRET: "test-client-secret", SESSION_SECRET: "test-session-secret" });
  fake.d1.execSchema(MIGRATION_SQL);
  const send = (pathAndQuery: string, init?: RequestInit) => handleGatewayRequest(new Request(`${ORIGIN}${pathAndQuery}`, init), fake.env, fakeGitHub);
  return { ...fake, send };
}

function cookieFrom(res: Response, name: string): string {
  const match = res.headers.getSetCookie().find((c) => c.startsWith(`${name}=`));
  return match?.split(";")[0] ?? "";
}

async function authorizeQuery(send: ReturnType<typeof setup>["send"]): Promise<string> {
  const reg = parseJson(await (await send("/oauth/register", { method: "POST", body: JSON.stringify({ client_name: "Claude Code", redirect_uris: [REDIRECT] }) })).text());
  const clientId = isRecord(reg) ? (readString(reg, "client_id") ?? "") : "";
  return new URLSearchParams({ response_type: "code", client_id: clientId, redirect_uri: REDIRECT, code_challenge: await sha256Base64Url(VERIFIER), code_challenge_method: "S256", state: "xyz" }).toString();
}

async function signIn(send: ReturnType<typeof setup>["send"], returnTo: string): Promise<{ session: string; location: string }> {
  const start = await send(`/auth/login?return_to=${encodeURIComponent(returnTo)}`);
  const state = new URL(start.headers.get("location") ?? "").searchParams.get("state") ?? "";
  const done = await send(`/auth/github/callback?code=abc&state=${state}`, { headers: { cookie: cookieFrom(start, "rvr_login") } });
  return { session: cookieFrom(done, "rvr_session"), location: done.headers.get("location") ?? "" };
}

test("an MCP client gets a sponsor token after GitHub sign-in and explicit approval", async () => {
  const { send, env } = setup();
  const query = await authorizeQuery(send);
  const anonymous = await send(`/oauth/authorize?${query}`);
  expect(anonymous.headers.get("location")).toContain("/auth/login?return_to=");

  const { session, location } = await signIn(send, `/oauth/authorize?${query}`);
  expect(location).toBe(`/oauth/authorize?${query}`);
  const consent = await send(location, { headers: { cookie: session } });
  expect(await consent.text()).toContain("Connect Claude Code?");

  const approve = (origin: string) =>
    send("/oauth/authorize", { method: "POST", headers: { cookie: session, origin }, body: `${query}&decision=approve` });
  expect((await approve("https://evil.example")).status).toBe(403);
  const back = new URL((await approve(ORIGIN)).headers.get("location") ?? "");
  expect(back.searchParams.get("state")).toBe("xyz");

  const tokenBody = new URLSearchParams({ grant_type: "authorization_code", code: back.searchParams.get("code") ?? "", client_id: new URLSearchParams(query).get("client_id") ?? "", redirect_uri: REDIRECT, code_verifier: VERIFIER });
  const tokens = parseJson(await (await send("/oauth/token", { method: "POST", body: tokenBody.toString() })).text());
  const access = isRecord(tokens) ? (readString(tokens, "access_token") ?? "") : "";
  const auth = await new OAuthServer(env.DB, ORIGIN).verifyBearerToken(`Bearer ${access}`);
  expect(auth?.sponsor_id).toMatch(/^sp-[0-9a-f]{16}$/);
  const again = await signIn(send, "/");
  const request = new Request(ORIGIN, { headers: { cookie: again.session } });
  expect(await resolveSponsor(request, new URL(ORIGIN), env, Date.now())).toEqual({ sponsor_id: auth?.sponsor_id });
});

test("sign-in rejects forged sessions, foreign return paths and script redirect URIs", async () => {
  const { send } = setup();
  const forged = await send("/api/sponsor/deploy", { method: "POST", headers: { cookie: "rvr_session=%7B%7D.bad", origin: ORIGIN }, body: "{}" });
  expect(forged.status).toBe(401);
  const { location } = await signIn(send, "//evil.example/steal");
  expect(location).toBe("/");
  const reg = await send("/oauth/register", { method: "POST", body: JSON.stringify({ redirect_uris: ["javascript:alert(1)"] }) });
  expect(reg.status).toBe(400);
});

test("a cancelled or expired GitHub sign-in shows a page with the way back", async () => {
  const { send } = setup();
  const start = await send(`/auth/login?return_to=${encodeURIComponent("/oauth/authorize?client_id=c1")}`);
  const denied = await send("/auth/github/callback?error=access_denied&state=x", { headers: { cookie: cookieFrom(start, "rvr_login") } });
  expect(denied.status).toBe(403);
  const page = await denied.text();
  expect(page).toContain("Sign-in cancelled");
  expect(page).toContain(encodeURIComponent("/oauth/authorize?client_id=c1"));
  expect((await send("/auth/github/callback?code=abc&state=stale")).headers.get("content-type")).toContain("text/html");
});

test("the name-only sign-in exists on loopback alone", async () => {
  const { send } = setup();
  const res = await send("/auth/login", { method: "POST", headers: { origin: ORIGIN }, body: "name=intruder" });
  expect(res.status).toBe(404);
  expect(res.headers.getSetCookie()).toEqual([]);
});
