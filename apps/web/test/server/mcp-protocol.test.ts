/** MCP revisions, limits and disconnecting an agent, through the real gateway. */

import { expect, test } from "vitest";
import { handleGatewayRequest } from "../../server/gateway.ts";
import { handleMcpRequest } from "../../server/mcp/handler.ts";
import type { McpWorldBridge } from "../../server/mcp/types.ts";
import { isRecord, parseJson, readString, sha256Base64Url } from "../../server/util.ts";
import { OAuthServer } from "../../server/auth/oauth.ts";
import { MCP_HEADERS } from "./mcp-cases.ts";
import { bootWorld } from "./world-fixtures.ts";

const ORIGIN = "http://localhost:8787";
const V = "2026-07-28";
const bridge: McpWorldBridge = {
  node: async () => ({ node_id: "n", max_units: 4, units: [] }),
  deploy: async () => ({ ok: false, error: "unavailable" }),
  execute: async () => ({ ok: true, result: "ok", delta: { telemetry: "", rf_messages: [] }, unitId: "unit-01" }),
  awaitTelemetry: async () => ({ ok: true, result: "", delta: { telemetry: "", rf_messages: [] }, unitId: "unit-01" }),
};

async function body(res: Response): Promise<Record<string, unknown>> {
  const parsed = parseJson(await res.text());
  return isRecord(parsed) ? parsed : {};
}

async function rpc(method: string, params: Record<string, unknown>, headers: Record<string, string>): Promise<{ status: number; result: Record<string, unknown>; code: unknown }> {
  const res = await handleMcpRequest(new Request(`${ORIGIN}/mcp`, { method: "POST", headers: { ...MCP_HEADERS, ...headers }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) }), "sp", bridge);
  const parsed = await body(res);
  return { status: res.status, result: isRecord(parsed["result"]) ? parsed["result"] : {}, code: isRecord(parsed["error"]) ? parsed["error"]["code"] : undefined };
}

const meta = { _meta: { "io.modelcontextprotocol/protocolVersion": V, "io.modelcontextprotocol/clientCapabilities": {} } };
const stateless = (method: string, name?: string) => ({ "mcp-protocol-version": V, "mcp-method": method, ...(name ? { "mcp-name": name } : {}) });

test("a stateless client discovers, lists and calls without a handshake", async () => {
  const discovered = await rpc("server/discover", meta, stateless("server/discover"));
  expect(discovered.result).toMatchObject({ resultType: "complete", cacheScope: "public", capabilities: { tools: {} } });
  expect(discovered.result["supportedVersions"]).toContain(V);
  expect((await rpc("tools/list", meta, stateless("tools/list"))).result).toMatchObject({ resultType: "complete", ttlMs: 3_600_000 });
  expect((await rpc("tools/call", { ...meta, name: "survey" }, stateless("tools/call", "survey"))).result["resultType"]).toBe("complete");
});

test("mismatched headers, unknown versions and unknown methods get their own errors", async () => {
  expect(await rpc("tools/list", meta, stateless("tools/call"))).toMatchObject({ status: 400, code: -32020 });
  expect(await rpc("tools/call", { ...meta, name: "survey" }, stateless("tools/call", "engage"))).toMatchObject({ status: 400, code: -32020 });
  const later = { _meta: { ...meta._meta, "io.modelcontextprotocol/protocolVersion": "2031-01-01" } };
  expect(await rpc("tools/list", later, { "mcp-protocol-version": "2031-01-01", "mcp-method": "tools/list" })).toMatchObject({ status: 400, code: -32022 });
  expect(await rpc("tools/list", {}, { "mcp-protocol-version": "2031-01-01" })).toMatchObject({ status: 400, code: -32602 });
  expect(await rpc("nope", meta, stateless("nope"))).toMatchObject({ status: 404, code: -32601 });
  expect(await rpc("tools/call", { name: "nope" }, {})).toMatchObject({ code: -32602 });
});

const opening = (protocolVersion: string) => ({ protocolVersion, capabilities: {}, clientInfo: { name: "c", version: "1" } });

test("older clients keep the handshake and get the version they asked for", async () => {
  expect((await rpc("initialize", opening("2025-06-18"), {})).result["protocolVersion"]).toBe("2025-06-18");
  expect((await rpc("initialize", opening("1999-01-01"), {})).result["protocolVersion"]).toBe("2025-11-25");
  expect((await rpc("tools/list", {}, {})).result["resultType"]).toBeUndefined();
});

async function connectedSponsor() {
  const booted = await bootWorld(null, { PUBLIC_ORIGIN: ORIGIN, ALLOWED_ORIGINS: ORIGIN });
  const oauth = new OAuthServer(booted.env.DB, ORIGIN);
  const verifier = "v".repeat(50);
  const redirectUri = "http://127.0.0.1:9999/cb";
  const reg = await body(await oauth.registerClient(JSON.stringify({ client_name: `Codex ${"x".repeat(200)}`, redirect_uris: [redirectUri] })));
  const clientId = readString(reg, "client_id") ?? "";
  const auth = await oauth.createAuthorizationCode({ clientId, redirectUri, codeChallenge: await sha256Base64Url(verifier), codeChallengeMethod: "S256", resource: `${ORIGIN}/mcp`, sponsorId: "dev-nova" });
  if (!auth.ok) throw new Error("authorize failed");
  const tokens = await body(await oauth.handleTokenRequest(new URLSearchParams({ grant_type: "authorization_code", code: auth.code, client_id: clientId, redirect_uri: redirectUri, code_verifier: verifier })));
  const send = (path: string, init?: RequestInit) => handleGatewayRequest(new Request(`${ORIGIN}${path}`, init), booted.env);
  const cookieFor = async (name: string) => (await send("/auth/login", { method: "POST", headers: { origin: ORIGIN }, body: `name=${name}&return_to=/` })).headers.getSetCookie()[0]?.split(";")[0] ?? "";
  const listTools = (headers: Record<string, string> = {}) => send("/mcp", { method: "POST", headers: { ...MCP_HEADERS, authorization: `Bearer ${readString(tokens, "access_token") ?? ""}`, ...headers }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }) });
  return { ...booted, send, cookieFor, listTools };
}

test("a sponsor can see and disconnect their own agents only", async () => {
  const { send, cookieFor, listTools } = await connectedSponsor();
  expect((await listTools()).status).toBe(200);
  const cookie = await cookieFor("nova");
  const agents = (await body(await send("/api/sponsor/agents", { headers: { cookie } })))["agents"];
  const first = Array.isArray(agents) && isRecord(agents[0]) ? agents[0] : {};
  expect(readString(first, "client_name")).toHaveLength(60);
  const disconnect = async (who: string) => send("/api/sponsor/disconnect", { method: "POST", headers: { cookie: await cookieFor(who), origin: ORIGIN }, body: JSON.stringify({ connection_id: first["connection_id"] }) });
  expect((await disconnect("rook")).status).toBe(404);
  expect((await listTools()).status).toBe(200);
  expect((await disconnect("nova")).status).toBe(200);
  expect((await listTools()).status).toBe(401);
  expect((await body(await send("/api/sponsor/agents", { headers: { cookie } })))["agents"]).toEqual([]);
});

test("/mcp refuses foreign origins and slows a sponsor that floods it", async () => {
  const { env, listTools } = await connectedSponsor();
  expect((await listTools({ origin: "https://evil.example" })).status).toBe(403);
  env.SPONSOR_LIMITER = { limit: async () => ({ success: false }) };
  const limited = await listTools();
  expect(limited.status).toBe(429);
  expect(limited.headers.get("retry-after")).toBe("60");
  expect(limited.headers.get("cache-control")).toContain("no-store");
});
