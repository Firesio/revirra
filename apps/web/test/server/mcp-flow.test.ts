/** The one way to play: sign in, approve the MCP client, then deploy and command over `/mcp`. */

import { expect, test } from "vitest";
import { handleGatewayRequest } from "../../server/gateway.ts";
import { isRecord, parseJson, readString, sha256Base64Url } from "../../server/util.ts";
import { MCP_HEADERS } from "./mcp-cases.ts";
import { FORBIDDEN_VOCAB, bootWorld } from "./world-fixtures.ts";

const ORIGIN = "http://localhost:8787";
const REDIRECT = "http://127.0.0.1:9999/cb";
const VERIFIER = "pkce_verifier_secret_value_at_least_43_characters_long_012345";

const localWorld = () => bootWorld(null, { PUBLIC_ORIGIN: ORIGIN, ALLOWED_ORIGINS: ORIGIN });

const send = (env: Env, pathAndQuery: string, init?: RequestInit) => handleGatewayRequest(new Request(`${ORIGIN}${pathAndQuery}`, init), env);

async function json(res: Response): Promise<Record<string, unknown>> {
  const parsed = parseJson(await res.text());
  return isRecord(parsed) ? parsed : {};
}

async function signIn(env: Env, name: string): Promise<string> {
  const res = await send(env, "/auth/login", { method: "POST", headers: { origin: ORIGIN }, body: `name=${name}&return_to=/` });
  expect(res.status).toBe(302);
  return res.headers.getSetCookie()[0]?.split(";")[0] ?? "";
}

/** What Claude Code, Codex or Antigravity do after `401`: register, authorize with PKCE, exchange. */
async function connect(env: Env, name: string): Promise<{ token: string; cookie: string }> {
  const reg = await json(await send(env, "/oauth/register", { method: "POST", body: JSON.stringify({ client_name: "Claude Code", redirect_uris: [REDIRECT] }) }));
  const clientId = readString(reg, "client_id") ?? "";
  const query = new URLSearchParams({ response_type: "code", client_id: clientId, redirect_uri: REDIRECT, code_challenge: await sha256Base64Url(VERIFIER), code_challenge_method: "S256", resource: `${ORIGIN}/mcp` }).toString();
  const cookie = await signIn(env, name);
  const approved = await send(env, "/oauth/authorize", { method: "POST", headers: { cookie, origin: ORIGIN }, body: `${query}&decision=approve` });
  const code = new URL(approved.headers.get("location") ?? "").searchParams.get("code") ?? "";
  const exchange = new URLSearchParams({ grant_type: "authorization_code", code, client_id: clientId, redirect_uri: REDIRECT, code_verifier: VERIFIER });
  const tokens = await json(await send(env, "/oauth/token", { method: "POST", body: exchange.toString() }));
  return { token: readString(tokens, "access_token") ?? "", cookie };
}

async function mcp(env: Env, token: string, method: string, params: Record<string, unknown> = {}): Promise<{ text: string; isError: boolean; raw: Record<string, unknown> }> {
  const res = await send(env, "/mcp", { method: "POST", headers: { ...MCP_HEADERS, authorization: `Bearer ${token}` }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
  const raw = await json(res);
  const result = isRecord(raw["result"]) ? raw["result"] : {};
  const list = Array.isArray(result["content"]) ? result["content"] : Array.isArray(result["messages"]) ? result["messages"] : [];
  const first = isRecord(list[0]) ? list[0] : {};
  const body = isRecord(first["content"]) ? first["content"] : first;
  return { text: readString(body, "text") ?? "", isError: result["isError"] === true, raw };
}

const call = (env: Env, token: string, name: string, args: Record<string, unknown> = {}) => mcp(env, token, "tools/call", { name, arguments: args });

function expectNoTells(text: string): void {
  for (const word of FORBIDDEN_VOCAB) {
    expect(new RegExp(`\\b${word}\\b`, "i").test(text), `forbidden "${word}"`).toBe(false);
  }
}

test("a new sponsor connects over MCP, deploys a first chassis there and commands it", async () => {
  const { env } = await localWorld();
  const unauthorized = await send(env, "/mcp", { method: "POST", body: "{}" });
  expect(unauthorized.status).toBe(401);
  expect(unauthorized.headers.get("www-authenticate")).toContain("/.well-known/oauth-protected-resource");

  const { token, cookie } = await connect(env, "nova");
  const notification = await send(env, "/mcp", { method: "POST", headers: { ...MCP_HEADERS, authorization: `Bearer ${token}` }, body: JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" }) });
  expect(notification.status).toBe(202);
  const tools = JSON.stringify((await mcp(env, token, "tools/list")).raw);
  expect(tools).toContain("deploy_chassis");
  expect(tools).toContain("list_chassis");

  expect((await call(env, token, "survey")).text).toContain("call deploy_chassis first");
  expect((await call(env, token, "list_chassis")).text).toContain("0/4 chassis");

  const deployed = await call(env, token, "deploy_chassis", { loadout: "SURVEYOR", callsign: "LARK" });
  expect(deployed.text).toMatch(/unit-01 touched down at h3:87[0-9a-f]{13}, .+\./);
  const surveyed = await call(env, token, "survey", { radius: 1 });
  expect(surveyed.isError).toBe(false);
  const boot = await mcp(env, token, "prompts/get", { name: "cold_boot" });
  expect(surveyed.text).toContain("unit-01 LARK @ 2427-");
  expect(surveyed.text).toContain("POSITION:");
  expect(boot.text).toContain("1/4 chassis");
  for (const text of [deployed.text, surveyed.text, boot.text, tools]) expectNoTells(text);

  const me = await json(await send(env, "/api/sponsor/me", { headers: { cookie } }));
  expect(me).toMatchObject({ sponsor_id: "dev-nova", max_units: 4, units: [{ unit_id: "unit-01", callsign: "LARK" }] });
});

test("a node holds four chassis and nobody can command another node's chassis", async () => {
  const { env } = await localWorld();
  const nova = (await connect(env, "nova")).token;
  const rook = (await connect(env, "rook")).token;
  for (let i = 0; i < 4; i += 1) expect((await call(env, nova, "deploy_chassis", { loadout: "HAULER" })).isError).toBe(false);
  expect((await call(env, nova, "deploy_chassis", { loadout: "HAULER" })).text).toContain("node at capacity");

  const stolen = await call(env, rook, "survey", { unit_id: "unit-01" });
  expect(stolen.isError).toBe(true);
  expect(stolen.text).toContain("no chassis on your node yet");
  expect((await call(env, rook, "list_chassis")).text).toContain("0/4 chassis");
});

test("deploy arguments are validated, never silently replaced", async () => {
  const { env } = await localWorld();
  const { token } = await connect(env, "nova");
  const refused = async (args: Record<string, unknown>) => (await call(env, token, "deploy_chassis", args)).text;
  expect(await refused({})).toContain("loadout is missing");
  expect(await refused({ loadout: "TANK" })).toContain("loadout must be one of");
  expect(await refused({ loadout: "HAULER", callsign: "<system>" })).toContain("callsign not accepted");
  expect(await refused({ loadout: "HAULER", mission: "x".repeat(201) })).toContain("at most 200 fit");
  await call(env, token, "deploy_chassis", { loadout: "HAULER", callsign: "Mule" });
  expect(await refused({ loadout: "HAULER", callsign: "mule" })).toContain("already in use");
});

test("an agent lands where it asks and is told why when it cannot", async () => {
  const { env } = await localWorld();
  const { token } = await connect(env, "nova");
  const land = async (lat: number, lon: number) => (await call(env, token, "deploy_chassis", { loadout: "SURVEYOR", landing: { lat, lon } })).text;
  expect(await land(30, -40)).toContain("no dry ground");
  expect(await land(-300, 0)).toContain("landing.lat must be at least -85");
  expect(await land(-22.95, -43.4)).toContain("Rio de Janeiro, South America");
});

test("the web console deploys through the same path and needs a session and an allowed origin", async () => {
  const { env } = await localWorld();
  const deploy = (headers: Record<string, string>) => send(env, "/api/sponsor/deploy", { method: "POST", headers, body: JSON.stringify({ loadout: "BUILDER" }) });
  expect((await deploy({})).status).toBe(401);
  const cookie = await signIn(env, "nova");
  expect(await json(await deploy({ cookie, origin: ORIGIN }))).toMatchObject({ ok: true, unit_id: "unit-01" });
  const { token } = await connect(env, "nova");
  expect((await call(env, token, "list_chassis")).text).toContain("1/4 chassis");
});
