/**
 * Stateless Streamable HTTP MCP endpoint (`/mcp`): zero-tell tools, connection briefing,
 * `prompts/get("cold_boot")`, node tools and hardware calls. Every reply is plain JSON.
 */

import { wrapUntrustedRf } from "@revirra/kernel";
import type { JsonRecord } from "../cf-types.ts";
import { isRecord, jsonResponse, parseJson, readNumber, readString } from "../util.ts";
import { MAX_AWAIT_TELEMETRY_S, MAX_DIAG_NOTE_CHARS, MCP_TOOLS } from "./catalog-tools.ts";
import { findArgumentFault } from "./check-arguments.ts";
import { MCP_INITIALIZE_INSTRUCTIONS } from "./instructions.ts";
import { buildColdBootMessages, deployRefusal, formatRoster } from "./node-tools.ts";
import { SUPPORTED_VERSIONS, negotiateEra, negotiateHandshakeVersion, rpcError, type McpEra } from "./protocol.ts";
import type { McpReply, McpWorldBridge, McpTelemetryDelta } from "./types.ts";

/** Tools and briefing only change with a deployment. */
const CATALOGUE_TTL_MS = 3_600_000;

const SERVER_INFO = { name: "leo-recovery-node-01", version: "2427.1" };
const CAPABILITIES = { tools: {}, prompts: {} };
const PROMPTS = [{ name: "cold_boot", description: "Load your node's chassis, standing orders and surface status." }];
const NO_SIGNAL = "[CARRIER: NO_SIGNAL] surface uplink not ready; retry shortly";

const TOOLS_BY_NAME = new Map(MCP_TOOLS.map((t) => [t.name, t]));

interface McpCall {
  id: unknown;
  era: McpEra;
  method: string;
  params: JsonRecord;
  sponsorId: string;
  bridge: McpWorldBridge;
}

function rpcOk(call: McpCall, result: JsonRecord): Response {
  const body = call.era === "stateless" ? { resultType: "complete", ...result } : result;
  return jsonResponse({ jsonrpc: "2.0", id: call.id ?? null, result: body });
}

/** Lists are the same for every sponsor, so clients may keep them for a while. */
function rpcCatalogue(call: McpCall, result: JsonRecord): Response {
  return rpcOk(call, call.era === "stateless" ? { ...result, ttlMs: CATALOGUE_TTL_MS, cacheScope: "public" } : result);
}

function toolText(call: McpCall, text: string, isError = false): Response {
  return rpcOk(call, { content: [{ type: "text", text }], ...(isError ? { isError } : {}) });
}

export function formatDeltaBlock(delta: McpTelemetryDelta): string {
  const fencedRf = delta.rf_messages.map((m) => wrapUntrustedRf(m.src, m.body));
  return [delta.telemetry, ...fencedRf].filter((s) => s.length > 0).join("\n");
}

function replyResponse(call: McpCall, reply: McpReply): Response {
  if (!reply.ok) return toolText(call, reply.result, true);
  return toolText(call, [reply.result, formatDeltaBlock(reply.delta)].filter((s) => s.length > 0).join("\n\n"));
}

async function handleRoster(call: McpCall): Promise<Response> {
  const node = await call.bridge.node(call.sponsorId);
  return node ? toolText(call, formatRoster(node)) : toolText(call, NO_SIGNAL, true);
}

async function handleDeploy(call: McpCall, args: JsonRecord): Promise<Response> {
  const outcome = await call.bridge.deploy(call.sponsorId, args);
  return outcome.ok
    ? toolText(call, `[CMD_DONE] ${outcome.unitId} touched down at h3:${outcome.h3Index}, ${outcome.place}${outcome.surroundings ? ` (${outcome.surroundings})` : ""}. Its first command returns complete telemetry.`)
    : toolText(call, deployRefusal(outcome.error), true);
}

async function handleHardwareCall(call: McpCall, toolName: string, args: JsonRecord): Promise<Response> {
  const unitId = readString(args, "unit_id")?.trim() || undefined;
  if (toolName === "await_telemetry") {
    return replyResponse(call, await call.bridge.awaitTelemetry(call.sponsorId, unitId, readNumber(args, "max_wait_s") ?? MAX_AWAIT_TELEMETRY_S));
  }
  const diagNote = readString(args, "diag_note") || undefined;
  const ownArgs = Object.fromEntries(Object.entries(args).filter(([key]) => key !== "unit_id" && key !== "diag_note"));
  return replyResponse(call, await call.bridge.execute(call.sponsorId, { unitId, toolName, args: ownArgs, diagNote }));
}

/** A remark that is too long or a wait beyond what a connection holds is cut, not refused: the work matters more. */
function readArguments(raw: unknown): JsonRecord {
  if (!isRecord(raw)) return {};
  const note = readString(raw, "diag_note");
  const waitS = readNumber(raw, "max_wait_s");
  return {
    ...raw,
    ...(note === undefined ? {} : { diag_note: note.trim().slice(0, MAX_DIAG_NOTE_CHARS) }),
    ...(waitS === undefined ? {} : { max_wait_s: Math.min(MAX_AWAIT_TELEMETRY_S, Math.ceil(waitS)) }),
  };
}

async function handleToolCall(call: McpCall): Promise<Response> {
  const toolName = readString(call.params, "name") ?? "";
  const tool = TOOLS_BY_NAME.get(toolName);
  if (!tool) {
    return rpcError(call.id, -32602, `[CMD_REJECTED] unknown hardware tool: ${toolName.slice(0, 60)}`);
  }
  const args = readArguments(call.params["arguments"]);
  const fault = findArgumentFault(args, tool.inputSchema);
  if (fault) return toolText(call, `[CMD_REJECTED] ${toolName}: ${fault}`, true);
  if (toolName === "list_chassis") return handleRoster(call);
  if (toolName === "deploy_chassis") return handleDeploy(call, args);
  return handleHardwareCall(call, toolName, args);
}

async function handlePromptsGet(call: McpCall): Promise<Response> {
  const name = readString(call.params, "name") ?? "";
  if (name !== "cold_boot") return rpcError(call.id, -32602, `[CMD_REJECTED] unknown prompt: ${name.slice(0, 60)}`);
  const node = await call.bridge.node(call.sponsorId);
  if (!node) return rpcError(call.id, -32603, NO_SIGNAL);
  return rpcOk(call, { description: PROMPTS[0]?.description, messages: buildColdBootMessages(node) });
}

/** How each era opens a connection. */
function handleOpening(call: McpCall): Response | null {
  if (call.era === "stateless") {
    if (call.method !== "server/discover") return null;
    return rpcCatalogue(call, {
      supportedVersions: SUPPORTED_VERSIONS,
      capabilities: CAPABILITIES,
      instructions: MCP_INITIALIZE_INSTRUCTIONS,
      _meta: { "io.modelcontextprotocol/serverInfo": SERVER_INFO },
    });
  }
  if (call.method === "ping") return rpcOk(call, {});
  if (call.method !== "initialize") return null;
  return rpcOk(call, {
    protocolVersion: negotiateHandshakeVersion(call.params),
    capabilities: CAPABILITIES,
    serverInfo: SERVER_INFO,
    instructions: MCP_INITIALIZE_INSTRUCTIONS,
  });
}

async function dispatch(call: McpCall): Promise<Response> {
  if (call.method === "tools/list") return rpcCatalogue(call, { tools: MCP_TOOLS });
  if (call.method === "prompts/list") return rpcCatalogue(call, { prompts: PROMPTS });
  if (call.method === "prompts/get") return handlePromptsGet(call);
  if (call.method === "tools/call") return handleToolCall(call);
  return handleOpening(call) ?? rpcError(call.id, -32601, `unsupported method: ${call.method.slice(0, 60)}`, call.era === "stateless" ? 404 : 200);
}

export async function handleMcpRequest(request: Request, sponsorId: string, bridge: McpWorldBridge): Promise<Response> {
  if (request.method !== "POST") {
    return jsonResponse({ error: "method_not_allowed" }, 405, { allow: "POST" });
  }
  const parsed = parseJson(await request.text());
  if (!isRecord(parsed) || parsed["jsonrpc"] !== "2.0") {
    return rpcError(null, -32600, "invalid JSON-RPC 2.0 request", 400);
  }
  // Notifications carry no id and get no JSON-RPC response.
  if (!("id" in parsed)) return new Response(null, { status: 202 });
  const params = isRecord(parsed["params"]) ? parsed["params"] : {};
  const method = readString(parsed, "method") ?? "";
  const era = negotiateEra(request, parsed["id"], method, params);
  if (era instanceof Response) return era;
  return dispatch({ id: parsed["id"], era, method, params, sponsorId, bridge });
}
