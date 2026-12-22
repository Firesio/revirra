/**
 * Stateless Streamable HTTP MCP endpoint (`/mcp`) on the official SDK: `2026-07-28` and the older
 * handshake revisions, one server per request. Every reply is one plain JSON body and nothing is
 * held open, so there is no stream, session or subscription.
 */

import { WebStandardStreamableHTTPServerTransport, createMcpHandler, isLegacyRequest } from "@modelcontextprotocol/server";
import { jsonResponse } from "../util.ts";
import { buildMcpServer, type McpSession } from "./server.ts";
import type { McpWorldBridge } from "./types.ts";

/** The SDK's own entry would answer these revisions over SSE, so they get a JSON transport here. */
async function answerHandshakeEra(request: Request, session: McpSession): Promise<Response> {
  const server = buildMcpServer(session);
  const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true });
  await server.connect(transport);
  return transport.handleRequest(request);
}

function answerStateless(request: Request, session: McpSession): Promise<Response> {
  const handler = createMcpHandler(() => buildMcpServer(session), { legacy: "reject", responseMode: "json", maxSubscriptions: 0 });
  return handler.fetch(request);
}

/** Private by default: an answer may hold one sponsor's chassis. */
function sealed(response: Response): Response {
  const headers = new Headers(response.headers);
  headers.set("cache-control", "private, no-store");
  return new Response(response.body, { status: response.status, headers });
}

export async function handleMcpRequest(request: Request, sponsorId: string, bridge: McpWorldBridge): Promise<Response> {
  if (request.method !== "POST") {
    return jsonResponse({ error: "method_not_allowed" }, 405, { allow: "POST" });
  }
  // One request, one order: a batch would pass any number of them through a single unit of budget.
  if ((await request.clone().text()).trimStart().startsWith("[")) {
    return jsonResponse({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "batches are not accepted" } }, 400);
  }
  const session = { sponsorId, bridge, gone: request.signal };
  const answer = (await isLegacyRequest(request)) ? answerHandshakeEra : answerStateless;
  return sealed(await answer(request, session));
}
