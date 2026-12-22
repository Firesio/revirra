/** What agents read must not move: answers are compared with ones recorded before the SDK. */

import { expect, test } from "vitest";
import { handleMcpRequest } from "../../server/mcp/handler.ts";
import { isRecord, parseJson } from "../../server/util.ts";
import before from "./fixtures/mcp-before.json";
import { CASES, FIXTURE_BRIDGE, eraRequest, rawRequest, type McpEra } from "./mcp-cases.ts";

const record = (value: unknown): Record<string, unknown> => (isRecord(value) ? value : {});

async function answer(request: Request): Promise<Record<string, unknown>> {
  return record(parseJson(await (await handleMcpRequest(request, "sp", FIXTURE_BRIDGE)).text()));
}

const ENVELOPE = new Set(["resultType", "_meta", "ttlMs", "cacheScope"]);

/** A `2026-07-28` result also names its server and type; the rest is what an older client gets. */
function content(body: Record<string, unknown>): unknown {
  if (body["error"]) return body["error"];
  return Object.fromEntries(Object.entries(record(body["result"])).filter(([key]) => !ENVELOPE.has(key)));
}

test.each<McpEra>(["handshake", "stateless"])("%s: tools, prompts, results and refusals are what they were", async (era) => {
  const tools = record((await answer(eraRequest(era, { method: "tools/list", params: {} })))["result"]);
  expect(JSON.stringify(tools["tools"])).toBe(JSON.stringify(before.tools));
  for (const [name, expected] of Object.entries(before.answers)) {
    const sent = CASES[name];
    expect(sent, name).toBeDefined();
    if (sent) expect(content(await answer(eraRequest(era, sent))), name).toStrictEqual(expected);
  }
});

test("briefing, server info and caching hints are what they were", async () => {
  const init = record((await answer(rawRequest({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "c", version: "1" } } })))["result"]);
  expect(init).toStrictEqual({ protocolVersion: "2025-06-18", capabilities: before.capabilities, serverInfo: before.serverInfo, instructions: before.instructions });
  const discovered = record((await answer(eraRequest("stateless", { method: "server/discover", params: {} })))["result"]);
  expect(discovered).toMatchObject({ capabilities: before.capabilities, instructions: before.instructions, _meta: { "io.modelcontextprotocol/serverInfo": before.serverInfo } });
  for (const method of ["server/discover", "tools/list", "prompts/list"]) {
    const result = record((await answer(eraRequest("stateless", { method, params: {} })))["result"]);
    expect(result, method).toMatchObject({ ttlMs: 3_600_000, cacheScope: "public" });
  }
});

test("GET and DELETE are refused as before", async () => {
  for (const [method, expected] of [["GET", before.get], ["DELETE", before.delete]] as const) {
    const res = await handleMcpRequest(new Request("http://localhost:8787/mcp", { method }), "sp", FIXTURE_BRIDGE);
    expect({ status: res.status, allow: res.headers.get("allow"), body: await res.text() }).toStrictEqual(expected);
  }
});
