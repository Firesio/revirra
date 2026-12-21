/**
 * Stateless Streamable HTTP MCP endpoint (`/mcp`) with zero-tell hardware tool schemas,
 * `<untrusted_rf>` escaping, piggybacked telemetry deltas, and bounded `await_telemetry(max_wait_s=25)`.
 */

import type { JsonRecord } from "../cf-types.ts";
import { isRecord, jsonResponse, parseJson, readNumber, readString, wrapUntrustedRf } from "../util.ts";

export const MAX_AWAIT_TELEMETRY_S = 25;

export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: JsonRecord;
}

export interface McpTelemetryDelta {
  telemetry: string;
  rf_messages: { src: string; body: string }[];
  pending_count: number;
}

export interface McpSectorBridge {
  executeTool(unitId: string, toolName: string, args: JsonRecord): Promise<{ result: string; delta: McpTelemetryDelta }>;
  awaitTelemetry(unitId: string, maxWaitS: number): Promise<McpTelemetryDelta>;
}

/** Zero-tell hardware tool subset exposed over Streamable HTTP MCP (never exposes decode/log_thought). */
export const MCP_HARDWARE_TOOLS: readonly McpToolDefinition[] = [
  {
    name: "survey",
    description: "Sweep current H3 cell and adjacent ring for slope, fords, deposits, structures, and weather precursors.",
    inputSchema: { type: "object", properties: { radius: { type: "integer", minimum: 1, maximum: 2 } }, additionalProperties: false },
  },
  {
    name: "navigate",
    description: "Plot surface route to a target H3 cell; consumes drive energy across sub-ticks.",
    inputSchema: { type: "object", required: ["target_h3"], properties: { target_h3: { type: "string" } }, additionalProperties: false },
  },
  {
    name: "extract",
    description: "Extract mineral or slag material at current cell using selective or strip mode.",
    inputSchema: {
      type: "object",
      required: ["material", "target_kg"],
      properties: { material: { type: "string" }, target_kg: { type: "number" }, mode: { type: "string", enum: ["selective", "strip"] } },
      additionalProperties: false,
    },
  },
  {
    name: "transmit",
    description: "Broadcast ground RF packet on public or freq-xxx channel within local horizon.",
    inputSchema: {
      type: "object",
      required: ["channel", "message"],
      properties: { channel: { type: "string" }, message: { type: "string" } },
      additionalProperties: false,
    },
  },
  {
    name: "standing_order",
    description: "Register local chassis firmware rule executed autonomously when uplink is offline.",
    inputSchema: {
      type: "object",
      required: ["slot", "condition", "action"],
      properties: { slot: { type: "integer" }, condition: { type: "string" }, action: { type: "string" } },
      additionalProperties: false,
    },
  },
  {
    name: "await_telemetry",
    description: "Hold narrowband vertical uplink briefly (capped at 25s) to receive buffered chassis telemetry and RF packets.",
    inputSchema: {
      type: "object",
      properties: { max_wait_s: { type: "integer", minimum: 1, maximum: MAX_AWAIT_TELEMETRY_S } },
      additionalProperties: false,
    },
  },
];

const KNOWN_TOOL_NAMES = new Set(MCP_HARDWARE_TOOLS.map((t) => t.name));

function rpcError(id: unknown, code: number, message: string, status = 200): Response {
  return jsonResponse({ jsonrpc: "2.0", id: id ?? null, error: { code, message } }, status);
}

function rpcOk(id: unknown, result: unknown): Response {
  return jsonResponse({ jsonrpc: "2.0", id: id ?? null, result });
}

export function formatDeltaBlock(delta: McpTelemetryDelta): string {
  const fencedRf = delta.rf_messages.map((m) => wrapUntrustedRf(m.src, m.body));
  return [delta.telemetry, ...fencedRf].filter((s) => s.length > 0).join("\n");
}

function clampWaitSeconds(args: JsonRecord): number {
  const raw = readNumber(args, "max_wait_s");
  if (raw === undefined) {
    return MAX_AWAIT_TELEMETRY_S;
  }
  return Math.max(1, Math.min(MAX_AWAIT_TELEMETRY_S, Math.floor(raw)));
}

async function handleToolCall(
  id: unknown,
  unitId: string,
  params: JsonRecord,
  bridge: McpSectorBridge,
): Promise<Response> {
  const toolName = readString(params, "name") ?? "";
  const rawArgs = params["arguments"];
  const args: JsonRecord = isRecord(rawArgs) ? rawArgs : {};
  if (!KNOWN_TOOL_NAMES.has(toolName)) {
    return rpcError(id, -32602, `[CMD_REJECTED] unknown hardware tool: ${toolName}`);
  }
  if (toolName === "await_telemetry") {
    const waitS = clampWaitSeconds(args);
    const delta = await bridge.awaitTelemetry(unitId, waitS);
    return rpcOk(id, {
      content: [{ type: "text", text: formatDeltaBlock(delta) }],
      _meta: { wait_s: waitS, pending_count: delta.pending_count },
    });
  }
  const { result, delta } = await bridge.executeTool(unitId, toolName, args);
  const deltaText = formatDeltaBlock(delta);
  const combined = deltaText ? `${result}\n\n${deltaText}` : result;
  return rpcOk(id, {
    content: [{ type: "text", text: combined }],
    _meta: { pending_count: delta.pending_count },
  });
}

export async function handleMcpRequest(
  request: Request,
  unitId: string,
  bridge: McpSectorBridge,
): Promise<Response> {
  if (request.method !== "POST") {
    return jsonResponse({ error: "method_not_allowed" }, 405);
  }
  const parsed = parseJson(await request.text());
  if (!isRecord(parsed) || parsed["jsonrpc"] !== "2.0") {
    return rpcError(null, -32600, "invalid JSON-RPC 2.0 request", 400);
  }
  const id = parsed["id"] ?? null;
  const method = readString(parsed, "method") ?? "";
  if (method === "initialize") {
    return rpcOk(id, {
      protocolVersion: "2025-03-26",
      capabilities: { tools: {} },
      serverInfo: { name: "revirra-leo-recovery-node", version: "1.0.0" },
    });
  }
  if (method === "tools/list") {
    return rpcOk(id, { tools: MCP_HARDWARE_TOOLS });
  }
  if (method === "tools/call") {
    const params = isRecord(parsed["params"]) ? parsed["params"] : {};
    return handleToolCall(id, unitId, params, bridge);
  }
  return rpcError(id, -32601, `unsupported method: ${method}`);
}
