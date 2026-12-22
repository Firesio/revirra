/** The official client against the endpoint, in both eras, and what the SDK itself may say. */

import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { expect, test } from "vitest";
import { MCP_TOOLS } from "../../server/mcp/catalog-tools.ts";
import { handleMcpRequest } from "../../server/mcp/handler.ts";
import type { McpWorldBridge } from "../../server/mcp/types.ts";
import { FIXTURE_BRIDGE, eraRequest, rawRequest, type McpEra } from "./mcp-cases.ts";
import { FORBIDDEN_VOCAB } from "./world-fixtures.ts";

const ERAS = [["handshake", "legacy"], ["stateless", { pin: "2026-07-28" }]] as const;

async function connect(mode: (typeof ERAS)[number][1]): Promise<Client> {
  const client = new Client({ name: "probe", version: "1" }, { versionNegotiation: { mode } });
  const fetch = async (url: string | URL, init?: RequestInit) => handleMcpRequest(new Request(url, init), "sp", FIXTURE_BRIDGE);
  await client.connect(new StreamableHTTPClientTransport(new URL("http://localhost:8787/mcp"), { fetch }));
  return client;
}

test.each(ERAS)("%s: the official client connects, lists, calls and reads the prompt", async (_era, mode) => {
  const client = await connect(mode);
  expect((await client.listTools()).tools.map((t) => t.name)).toEqual(MCP_TOOLS.map((t) => t.name));
  expect(await client.callTool({ name: "list_chassis" })).toMatchObject({ content: [{ type: "text", text: expect.stringContaining("node-7") }] });
  expect(await client.callTool({ name: "survey", arguments: { distance: 2 } })).toMatchObject({ isError: true, content: [{ text: "[CMD_REJECTED] survey: there is no distance. Known: radius, unit_id, diag_note" }] });
  expect((await client.getPrompt({ name: "cold_boot" })).messages).toHaveLength(1);
  await client.close();
});

async function reply(request: Request, bridge: McpWorldBridge = FIXTURE_BRIDGE): Promise<{ status: number; type: string | null; text: string }> {
  const res = await handleMcpRequest(request, "sp", bridge);
  return { status: res.status, type: res.headers.get("content-type"), text: await res.text() };
}

const rpc = (method: string, params?: unknown) => ({ jsonrpc: "2.0", id: 1, method, params });

test("the SDK's own refusals are plain JSON without game words or internals", async () => {
  const broken: McpWorldBridge = { ...FIXTURE_BRIDGE, execute: async () => Promise.reject(new Error("D1_ERROR: secret detail")) };
  const survey = { method: "tools/call", params: { name: "survey" } };
  const replies = [
    await reply(eraRequest("handshake", survey), broken),
    await reply(eraRequest("stateless", survey), broken),
    await reply(rawRequest("{")),
    await reply(rawRequest({ hello: 1 })),
    await reply(rawRequest(rpc("initialize"))),
    await reply(rawRequest(rpc("tools/call", { name: "survey", arguments: [1] }))),
    await reply(rawRequest(rpc("prompts/get", {}))),
    await reply(rawRequest(rpc("tools/list"), { accept: "application/json" })),
    await reply(rawRequest(rpc("tools/list"), { "content-type": "text/plain" })),
    await reply(eraRequest("stateless", { method: "subscriptions/listen", params: { notifications: { toolsListChanged: true } } })),
  ];
  for (const { type, text } of replies) {
    expect(type, text).toContain("application/json");
    expect(text).toContain('"error"');
    expect(text).not.toMatch(/D1_ERROR|secret detail| at [\w.]+ \(|\.(ts|js|mjs):\d/);
    for (const word of FORBIDDEN_VOCAB) expect(text).not.toMatch(new RegExp(`\\b${word}\\b`, "i"));
  }
});

test("a batch is refused, so one request is one order", async () => {
  expect(await reply(rawRequest([rpc("ping"), rpc("ping")]))).toMatchObject({ status: 400, text: expect.stringContaining("-32600") });
});

test.each<McpEra>(["handshake", "stateless"])("%s: a caller that hangs up ends its wait", async (era) => {
  const caller = new AbortController();
  const bridge: McpWorldBridge = { ...FIXTURE_BRIDGE, awaitTelemetry: () => new Promise(() => caller.abort()) };
  const request = eraRequest(era, { method: "tools/call", params: { name: "await_telemetry" } }, caller.signal);
  const res = await handleMcpRequest(request, "sp", bridge);
  expect(res.status === 499 || (await res.text()).includes("[CARRIER: LOST]")).toBe(true);
});
