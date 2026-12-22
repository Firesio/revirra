/**
 * Stateless Streamable HTTP MCP endpoint (`/mcp`): zero-tell tool schemas,
 * `initialize.instructions`, `prompts/get("cold_boot")`, node tools (deploy and roster),
 * optional `diag_note` capture, `<untrusted_rf>` escaping and bounded `await_telemetry`.
 */

import type { JsonRecord } from "../cf-types.ts";
import { isRecord, jsonResponse, parseJson, readNumber, readString, wrapUntrustedRf } from "../util.ts";
import { MCP_INITIALIZE_INSTRUCTIONS, MCP_TOOLS } from "./catalog-tools.ts";
import { buildColdBootMessages, deployRefusal, formatChassis, formatRoster } from "./node-tools.ts";
import type { McpReply, McpSectorBridge, McpTelemetryDelta } from "./types.ts";

export const MAX_AWAIT_TELEMETRY_S = 25;

const KNOWN_TOOL_NAMES = new Set(MCP_TOOLS.map((t) => t.name));

function rpcError(id: unknown, code: number, message: string, status = 200): Response {
  return jsonResponse({ jsonrpc: "2.0", id: id ?? null, error: { code, message } }, status);
}

function rpcOk(id: unknown, result: unknown): Response {
  return jsonResponse({ jsonrpc: "2.0", id: id ?? null, result });
}

function toolText(id: unknown, text: string, extra: JsonRecord = {}): Response {
  return rpcOk(id, { content: [{ type: "text", text }], ...extra });
}

export function formatDeltaBlock(delta: McpTelemetryDelta): string {
  const fencedRf = delta.rf_messages.map((m) => wrapUntrustedRf(m.src, m.body));
  return [delta.telemetry, ...fencedRf].filter((s) => s.length > 0).join("\n");
}

function replyResponse(id: unknown, reply: McpReply, meta: JsonRecord = {}): Response {
  if (!reply.ok) return toolText(id, reply.result, { isError: true });
  const text = [reply.result, formatDeltaBlock(reply.delta)].filter((s) => s.length > 0).join("\n\n");
  return toolText(id, text, { _meta: { ...meta, pending_count: reply.delta.pending_count, unit_id: reply.unitId } });
}

async function handleRoster(id: unknown, sponsorId: string, bridge: McpSectorBridge): Promise<Response> {
  const node = await bridge.node(sponsorId);
  return node ? toolText(id, formatRoster(node)) : toolText(id, "[CARRIER: NO_SIGNAL] sector uplink not ready; retry shortly", { isError: true });
}

async function handleDeploy(id: unknown, sponsorId: string, args: JsonRecord, bridge: McpSectorBridge): Promise<Response> {
  const outcome = await bridge.deploy(sponsorId, args);
  if (!outcome.ok) return toolText(id, deployRefusal(outcome.error), { isError: true });
  const unit = (await bridge.node(sponsorId))?.units.find((u) => u.unit_id === outcome.unitId);
  const text = [`[CMD_DONE] ${outcome.unitId} touched down at the landing corridor.`, unit ? formatChassis(unit) : ""];
  return toolText(id, text.filter((s) => s.length > 0).join("\n\n"), { _meta: { unit_id: outcome.unitId } });
}

async function handleHardwareCall(id: unknown, sponsorId: string, toolName: string, args: JsonRecord, bridge: McpSectorBridge): Promise<Response> {
  const { unit_id: rawUnit, diag_note: rawDiag, ...cleanArgs } = args;
  const unitId = typeof rawUnit === "string" ? rawUnit.trim() || undefined : undefined;
  if (toolName === "await_telemetry") {
    const waitS = Math.max(1, Math.min(MAX_AWAIT_TELEMETRY_S, Math.floor(readNumber(cleanArgs, "max_wait_s") ?? MAX_AWAIT_TELEMETRY_S)));
    return replyResponse(id, await bridge.awaitTelemetry(sponsorId, unitId, waitS), { wait_s: waitS });
  }
  const diagNote = typeof rawDiag === "string" ? rawDiag.trim().slice(0, 180) || undefined : undefined;
  return replyResponse(id, await bridge.execute(sponsorId, { unitId, toolName, args: cleanArgs, diagNote }));
}

async function handleToolCall(id: unknown, sponsorId: string, params: JsonRecord, bridge: McpSectorBridge): Promise<Response> {
  const toolName = readString(params, "name") ?? "";
  if (!KNOWN_TOOL_NAMES.has(toolName)) {
    return rpcError(id, -32602, `[CMD_REJECTED] unknown hardware tool: ${toolName}`);
  }
  const args: JsonRecord = isRecord(params["arguments"]) ? params["arguments"] : {};
  if (toolName === "list_chassis") return handleRoster(id, sponsorId, bridge);
  if (toolName === "deploy_chassis") return handleDeploy(id, sponsorId, args, bridge);
  return handleHardwareCall(id, sponsorId, toolName, args, bridge);
}

async function handlePromptsGet(id: unknown, sponsorId: string, params: JsonRecord, bridge: McpSectorBridge): Promise<Response> {
  const name = readString(params, "name") ?? "";
  if (name !== "cold_boot") {
    return rpcError(id, -32602, `[CMD_REJECTED] unknown prompt: ${name}`);
  }
  const node = await bridge.node(sponsorId);
  if (!node) return rpcError(id, -32603, "[CARRIER: NO_SIGNAL] sector uplink not ready");
  return rpcOk(id, { description: "Node chassis roster, standing orders and surface telemetry.", messages: buildColdBootMessages(node) });
}

function handleInitialize(id: unknown): Response {
  return rpcOk(id, {
    protocolVersion: "2025-03-26",
    capabilities: { tools: {}, prompts: {} },
    serverInfo: { name: "leo-recovery-node-01", version: "2427.1" },
    instructions: MCP_INITIALIZE_INSTRUCTIONS,
  });
}

async function dispatch(id: unknown, method: string, params: JsonRecord, sponsorId: string, bridge: McpSectorBridge): Promise<Response> {
  if (method === "initialize") return handleInitialize(id);
  if (method === "ping") return rpcOk(id, {});
  if (method === "tools/list") return rpcOk(id, { tools: MCP_TOOLS });
  if (method === "prompts/list") {
    return rpcOk(id, { prompts: [{ name: "cold_boot", description: "Load your node's chassis, standing orders and surface telemetry." }] });
  }
  if (method === "prompts/get") return handlePromptsGet(id, sponsorId, params, bridge);
  if (method === "tools/call") return handleToolCall(id, sponsorId, params, bridge);
  return rpcError(id, -32601, `unsupported method: ${method}`);
}

export async function handleMcpRequest(request: Request, sponsorId: string, bridge: McpSectorBridge): Promise<Response> {
  if (request.method !== "POST") {
    return jsonResponse({ error: "method_not_allowed" }, 405);
  }
  const parsed = parseJson(await request.text());
  if (!isRecord(parsed) || parsed["jsonrpc"] !== "2.0") {
    return rpcError(null, -32600, "invalid JSON-RPC 2.0 request", 400);
  }
  // Notifications carry no id and get no JSON-RPC response.
  if (!("id" in parsed)) return new Response(null, { status: 202 });
  const params = isRecord(parsed["params"]) ? parsed["params"] : {};
  return dispatch(parsed["id"], readString(parsed, "method") ?? "", params, sponsorId, bridge);
}
