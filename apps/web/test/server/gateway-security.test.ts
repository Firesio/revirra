/** What a browser on another site, a forged cookie or a flood must not get. */

import { expect, test } from "vitest";
import { handleGatewayRequest, type GatewayDeps } from "../../server/gateway.ts";
import { earthOf } from "../../server/world/world-do.ts";
import { createTestEnv } from "./test-env.ts";

const ORIGIN = "https://revirra.org";
const EVIL = "https://evil.example";

const fakeGitHub: GatewayDeps = {
  fetchImpl: async (input) => Response.json(input.endsWith("/access_token") ? { access_token: "gho_test" } : { id: 7 }),
};

const cookieFrom = (res: Response, name: string): string => res.headers.getSetCookie().find((c) => c.startsWith(`${name}=`))?.split(";")[0] ?? "";

async function setup(overrides: Partial<Env> = {}) {
  const env = await createTestEnv({ GITHUB_CLIENT_ID: "id", GITHUB_CLIENT_SECRET: "secret", SESSION_SECRET: "session-secret", ...overrides });
  const send = (path: string, init?: RequestInit, deps: GatewayDeps = fakeGitHub) => handleGatewayRequest(new Request(`${ORIGIN}${path}`, init), env, deps);
  return { env, send };
}

async function signIn(send: Awaited<ReturnType<typeof setup>>["send"]) {
  const start = await send("/auth/login");
  const state = new URL(start.headers.get("location") ?? "").searchParams.get("state") ?? "";
  const done = await send(`/auth/github/callback?code=abc&state=${state}`, { headers: { cookie: cookieFrom(start, "rvr_login") } });
  return { start, done, session: cookieFrom(done, "rvr_session") };
}

test("sign-in cookies are signed, scoped and hidden from scripts, and cannot stand in for each other", async () => {
  const { send } = await setup();
  const { start, done, session } = await signIn(send);
  for (const cookie of [...start.headers.getSetCookie(), ...done.headers.getSetCookie()]) {
    for (const attribute of ["HttpOnly", "Secure", "SameSite=Lax", "Path=/"]) expect(cookie).toContain(attribute);
  }
  const me = (cookie: string, deps?: GatewayDeps) => send("/api/sponsor/me", { headers: { cookie } }, deps);
  expect((await me(session)).status).toBe(200);
  expect((await me(cookieFrom(start, "rvr_login").replace("rvr_login", "rvr_session"))).status).toBe(401);
  expect((await me(session.replace("sp-", "sp-x"))).status).toBe(401);
  expect((await me(session, { now: () => Date.now() + 8 * 86_400_000 })).status).toBe(401);
});

test("a request from another site changes nothing, sign-out included", async () => {
  const { send } = await setup();
  const { session } = await signIn(send);
  const post = (path: string, origin?: string) => send(path, { method: "POST", headers: { cookie: session, ...(origin ? { origin } : {}) }, body: "{}" });
  for (const path of ["/api/sponsor/deploy", "/api/sponsor/directive", "/api/sponsor/ping", "/api/sponsor/disconnect", "/auth/logout"]) {
    for (const origin of [EVIL, undefined]) {
      const res = await post(path, origin);
      expect(res.status, `${path} from ${String(origin)}`).toBe(403);
      expect(res.headers.getSetCookie()).toEqual([]);
    }
  }
  const out = await post("/auth/logout?return_to=/play", ORIGIN);
  expect([out.status, out.headers.get("location")]).toEqual([302, "/play"]);
  expect(out.headers.getSetCookie()[0]).toMatch(/^rvr_session=;.*Max-Age=0/);
});

test("return_to never leads to another site", async () => {
  const { send } = await setup();
  for (const target of ["//evil.example", "/%5Cevil.example", "https://evil.example", "/%09/evil.example", "/%0A/evil.example"]) {
    const res = await send(`/auth/logout?return_to=${target}`, { method: "POST", headers: { origin: ORIGIN } });
    expect(res.headers.get("location"), target).toBe("/");
  }
});

test("the consent page cannot be framed and shows a client name as text", async () => {
  const { send } = await setup();
  const registered = await send("/oauth/register", { method: "POST", body: JSON.stringify({ client_name: "<script>x</script>", redirect_uris: ["http://127.0.0.1:9/cb"] }) });
  const { client_id: clientId } = await registered.json<{ client_id: string }>();
  const { session } = await signIn(send);
  const query = new URLSearchParams({ response_type: "code", client_id: clientId, redirect_uri: "http://127.0.0.1:9/cb", code_challenge: "c".repeat(43), code_challenge_method: "S256", state: '"><script>' });
  const consent = await send(`/oauth/authorize?${query.toString()}`, { headers: { cookie: session } });
  expect(consent.headers.get("x-frame-options")).toBe("DENY");
  expect(consent.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
  expect(consent.headers.get("cache-control")).toBe("no-store");
  const page = await consent.text();
  expect(page).toContain("&lt;script&gt;x&lt;/script&gt;");
  expect(page).not.toContain("<script>");
});

test("sign-in and sponsor calls are budgeted", async () => {
  const full: RateLimit = { limit: async () => ({ success: false }) };
  const { env, send } = await setup();
  const { session } = await signIn(send);
  env.AUTH_LIMITER = full;
  for (const path of ["/auth/login", "/oauth/register", "/oauth/token", "/oauth/authorize"]) expect((await send(path, { method: "POST" })).status, path).toBe(429);
  env.SPONSOR_LIMITER = full;
  const limited = await send("/api/sponsor/me", { headers: { cookie: session } });
  expect([limited.status, limited.headers.get("retry-after")]).toEqual([429, "60"]);
});

test("world controls do not exist away from loopback, at the gateway or on the object", async () => {
  const { env, send } = await setup();
  for (const action of ["advance", "event", "pacing"]) expect((await send(`/api/dev/world/${action}`, { method: "POST" })).status).toBe(404);
  expect((await send("/api/dev/world/inspect")).status).toBe(404);
  const direct = await earthOf(env).fetch(new Request("https://world.internal/rpc/dev-advance", { method: "POST" }));
  expect(direct.status).toBe(404);
});

test("public snapshots go through the cached entrypoint and nothing private is cacheable", async () => {
  const { send } = await setup();
  const cached = await send("/cdn/world.json", undefined, { fetchSnapshot: async () => new Response("cached") });
  expect(await cached.text()).toBe("cached");
  for (const path of ["/healthz", "/api/world/status", "/api/sponsor/me"]) expect((await send(path)).headers.get("cache-control"), path).toBe("private, no-store");
});

test("sponsor input is held to its schema at the edge", async () => {
  const { send } = await setup();
  const { session } = await signIn(send);
  const post = async (action: string, body: string) => {
    const res = await send(`/api/sponsor/${action}`, { method: "POST", headers: { cookie: session, origin: ORIGIN }, body });
    return [res.status, await res.json()];
  };
  expect(await post("deploy", "{")).toEqual([400, { error: "invalid_json" }]);
  expect(await post("deploy", JSON.stringify({ loadout: "TANK" }))).toEqual([400, { ok: false, error: "invalid_loadout" }]);
  expect(await post("deploy", JSON.stringify({ loadout: "HAULER", landing: { lat: 89, lon: 0 } }))).toEqual([400, { ok: false, error: "invalid_landing" }]);
  expect(await post("deploy", JSON.stringify({ loadout: "HAULER", mission: "x".repeat(201) }))).toEqual([400, { ok: false, error: "invalid_orders" }]);
  expect(await post("deploy", JSON.stringify({ loadout: "HAULER", callsign: "<b>" }))).toEqual([400, { ok: false, error: "invalid_callsign" }]);
  expect(await post("directive", JSON.stringify({ text: 5 }))).toEqual([400, { error: "invalid_request" }]);
  expect(await post("disconnect", "{}")).toEqual([400, { error: "invalid_request" }]);
});
