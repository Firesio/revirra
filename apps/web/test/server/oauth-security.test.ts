/** What a hostile client, another site or a stale token must not get from the OAuth server. */

import { expect, test } from "vitest";
import { sponsorOfToken } from "../../server/auth/provider.ts";
import { readString } from "../../server/util.ts";
import * as client from "./oauth-client.ts";
import { createTestEnv } from "./test-env.ts";

const ORIGIN = "http://localhost:8787";

async function setup() {
  const env = await createTestEnv({ PUBLIC_ORIGIN: ORIGIN, ALLOWED_ORIGINS: ORIGIN });
  const send = client.gateway(env, ORIGIN);
  const cookie = await client.signInLocally(send, ORIGIN, "nova");
  const authorize = (query: URLSearchParams) => send(`/oauth/authorize?${query.toString()}`, { headers: { cookie } });
  return { env, send, cookie, authorize };
}

/** A refusal that sends nobody anywhere, so a registered address is no open redirect. */
async function expectRefused(res: Response, label: string): Promise<void> {
  expect(res.status, label).toBe(400);
  expect(res.headers.get("location"), label).toBeNull();
  await res.text();
}

test("discovery names /mcp, S256 alone, both ways to register and no implicit flow", async () => {
  const { send } = await setup();
  const unauthorized = await send("/mcp", { method: "POST", body: "{}" });
  expect(unauthorized.headers.get("www-authenticate")).toBe(`Bearer resource_metadata="${ORIGIN}/.well-known/oauth-protected-resource/mcp", scope="node:operate"`);
  const refused = await client.listTools(send, "trust-nova:abcdefgh12345678:nope");
  expect(refused.headers.get("www-authenticate")).toContain('error="invalid_token"');
  for (const path of ["/.well-known/oauth-protected-resource", "/.well-known/oauth-protected-resource/mcp"]) {
    expect(await client.jsonOf(await send(path))).toMatchObject({ resource: `${ORIGIN}/mcp`, authorization_servers: [ORIGIN] });
  }
  expect(await client.jsonOf(await send("/.well-known/oauth-authorization-server"))).toMatchObject({
    issuer: ORIGIN,
    authorization_endpoint: `${ORIGIN}/oauth/authorize`,
    registration_endpoint: `${ORIGIN}/oauth/register`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    code_challenge_methods_supported: ["S256"],
    client_id_metadata_document_supported: true,
  });
});

test("PKCE S256 is required of every client, one with a secret included", async () => {
  const { send, authorize } = await setup();
  const secretive = await client.clientIdOf(send, { token_endpoint_auth_method: "client_secret_post" });
  for (const clientId of [await client.clientIdOf(send), secretive]) {
    const plain = await client.authorizeQuery(clientId, { code_challenge_method: "plain" });
    await expectRefused(await authorize(plain), "plain");
    const none = await client.authorizeQuery(clientId);
    none.delete("code_challenge");
    none.delete("code_challenge_method");
    await expectRefused(await authorize(none), "no challenge");
  }
  await expectRefused(await authorize(await client.authorizeQuery(secretive, { response_type: "token" })), "implicit");
});

test("a redirect URI is the registered one, any port on loopback, and refusals redirect nowhere", async () => {
  const { send, cookie, authorize } = await setup();
  const clientId = await client.clientIdOf(send, { redirect_uris: ["http://localhost:1111/cb", "http://127.0.0.1:1111/cb", "cursor://anysphere.cursor-mcp/oauth/callback"] });
  for (const uri of ["http://localhost:50123/cb", "http://127.0.0.1:2/cb", "cursor://anysphere.cursor-mcp/oauth/callback"]) {
    const query = await client.authorizeQuery(clientId, { redirect_uri: uri });
    const approved = await client.decide(send, ORIGIN, cookie, query);
    expect(approved.headers.get("location")?.startsWith(`${uri}?code=`), uri).toBe(true);
    expect((await client.exchange(send, query, approved)).status, uri).toBe(200);
  }
  for (const uri of ["http://localhost:1111/other", "http://evil.example/cb", "https://evil.example/cb", "cursor://other/oauth/callback"]) {
    const query = await client.authorizeQuery(clientId, { redirect_uri: uri });
    await expectRefused(await authorize(query), uri);
    await expectRefused(await client.decide(send, ORIGIN, cookie, query), uri);
  }
  expect((await client.registerClient(send, { redirect_uris: ["http://evil.example/cb"] })).status).toBe(400);
});

test("every authorization asks again: no remembered approval and no approval by link", async () => {
  const { send, cookie, authorize } = await setup();
  const query = await client.authorizeQuery(await client.clientIdOf(send));
  await client.decide(send, ORIGIN, cookie, query);
  const again = await authorize(query);
  expect(again.status).toBe(200);
  expect(await again.text()).toContain("Connect Claude Code?");
  const byLink = await send(`/oauth/authorize?${query.toString()}&decision=approve`, { headers: { cookie } });
  expect([byLink.status, byLink.headers.get("location")]).toEqual([200, null]);
  const denied = new URL((await client.decide(send, ORIGIN, cookie, query, "deny")).headers.get("location") ?? "");
  expect([denied.searchParams.get("error"), denied.searchParams.get("state"), denied.searchParams.get("code")]).toEqual(["access_denied", "xyz", null]);
});

test("a token is good for this /mcp alone", async () => {
  const { env, send, cookie, authorize } = await setup();
  const clientId = await client.clientIdOf(send);
  await expectRefused(await authorize(await client.authorizeQuery(clientId, { resource: "https://other.example/mcp" })), "foreign resource");

  const query = await client.authorizeQuery(clientId, { resource: `${ORIGIN}/mcp` });
  const approved = await client.decide(send, ORIGIN, cookie, query);
  const wrong = await client.exchange(send, query, approved, { resource: "https://other.example/mcp" });
  expect(await client.jsonOf(wrong)).toMatchObject({ error: "invalid_target" });
  const { access } = await client.connect(send, ORIGIN, cookie);
  expect(await sponsorOfToken(env, access)).toBe("trust-nova");
  expect(await sponsorOfToken({ ...env, PUBLIC_ORIGIN: "https://revirra.org" }, access)).toBeNull();
});

test("a code works once, and a second try ends the grant", async () => {
  const { env, send, cookie } = await setup();
  const query = await client.authorizeQuery(await client.clientIdOf(send));
  const approved = await client.decide(send, ORIGIN, cookie, query);
  const access = readString(await client.jsonOf(await client.exchange(send, query, approved)), "access_token") ?? "";
  expect(await sponsorOfToken(env, access)).toBe("trust-nova");
  expect((await client.exchange(send, query, approved)).status).toBe(400);
  expect(await sponsorOfToken(env, access)).toBeNull();
});

test("a token without its grant is refused, and an unexchanged approval is not listed", async () => {
  const { env, send, cookie } = await setup();
  const query = await client.authorizeQuery(await client.clientIdOf(send));
  await client.decide(send, ORIGIN, cookie, query);
  const agents = async () => (await client.jsonOf(await send("/api/sponsor/agents", { headers: { cookie } })))["agents"];
  expect(await agents()).toEqual([]);
  const { access } = await client.connect(send, ORIGIN, cookie);
  expect(await agents()).toHaveLength(1);
  // What a disconnect leaves when the listing of tokens had not yet seen this one.
  await env.OAUTH_KV.delete(`grant:trust-nova:${access.split(":")[1] ?? ""}`);
  expect((await client.listTools(send, access)).status).toBe(401);
});

test("signing in replaces a session planted in the browser, and another site cannot sign it in", async () => {
  const { send, cookie: planted } = await setup();
  const signIn = (origin: string) => send("/auth/login", { method: "POST", headers: { origin, cookie: planted }, body: "name=rook&return_to=/" });
  const fresh = client.cookieFrom(await signIn(ORIGIN), "rvr_session");
  expect(fresh).not.toBe(planted);
  expect(await (await send("/api/sponsor/me", { headers: { cookie: fresh } })).json()).toMatchObject({ sponsor_id: "trust-rook" });
  const foreign = await signIn("https://evil.example");
  expect([foreign.status, foreign.headers.getSetCookie()]).toEqual([403, []]);
});
