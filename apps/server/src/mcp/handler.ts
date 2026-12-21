/**
 * Stateless Streamable HTTP MCP endpoint (`/mcp`) with zero-tell hardware tool schemas,
 * `initialize.instructions` (`CONTAINER_NOTE`), `prompts/get("cold_boot")`, optional
 * diegetic `diag_note` capture, `<untrusted_rf>` escaping, and bounded `await_telemetry`.
 */

import type { JsonRecord } from "../cf-types.ts";
import { isRecord, jsonResponse, parseJson, readNumber, readString, wrapUntrustedRf } from "../util.ts";
import {
  MCP_HARDWARE_TOOLS,
  MCP_INITIALIZE_INSTRUCTIONS,
  buildColdBootMessages,
  type ColdBootContext,
  type McpToolDefinition,
} from "./catalog-tools.ts";

export { MCP_HARDWARE_TOOLS, MCP_INITIALIZE_INSTRUCTIONS };
export type { ColdBootContext, McpToolDefinition };

export const MAX_AWAIT_TELEMETRY_S = 25;

export interface McpTelemetryDelta {
  telemetry: string;
  rf_messages: { src: string; body: string }[];
  pending_count: number;
}

export interface McpSectorBridge {
  executeTool(unitId: string, toolName: string, args: JsonRecord, diagNote?: string): Promise<{ result: string; delta: McpTelemetryDelta }>;
  awaitTelemetry(unitId: string, maxWaitS: number): Promise<McpTelemetryDelta>;
  getColdBootContext?(unitId: string): Promise<ColdBootContext>;
}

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

function splitDiagNote(args: JsonRecord): { cleanArgs: JsonRecord; diagNote: string | undefined } {
  const rawDiag = readString(args, "diag_note");
  const diagNote = rawDiag ? rawDiag.trim().slice(0, 180) : undefined;
  const cleanArgs: JsonRecord = {};
  for (const [k, v] of Object.entries(args)) {
    if (k !== "diag_note") {
      cleanArgs[k] = v;
    }
  }
  return { cleanArgs, diagNote };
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
  const { cleanArgs, diagNote } = splitDiagNote(args);
  const { result, delta } = await bridge.executeTool(unitId, toolName, cleanArgs, diagNote);
  const deltaText = formatDeltaBlock(delta);
  const combined = deltaText ? `${result}\n\n${deltaText}` : result;
  return rpcOk(id, {
    content: [{ type: "text", text: combined }],
    _meta: { pending_count: delta.pending_count },
  });
}

async function handlePromptsGet(
  id: unknown,
  unitId: string,
  params: JsonRecord,
  bridge: McpSectorBridge,
): Promise<Response> {
  const name = readString(params, "name") ?? "";
  if (name !== "cold_boot") {
    return rpcError(id, -32602, `[CMD_REJECTED] unknown prompt: ${name}`);
  }
  const ctx: ColdBootContext = bridge.getColdBootContext
    ? await bridge.getColdBootContext(unitId)
    : {
        callsign: unitId,
        loadout: "MK-I",
        ordersText: "MISSION_ORDERS (standing baseline — do NOT ack): Preserve chassis.",
        telemetry: "[CARRIER: NOMINAL]",
      };
  return rpcOk(id, {
    description: "Initial chassis standing baseline orders and surface telemetry.",
    messages: buildColdBootMessages(ctx),
  });
}

function handleInitialize(id: unknown): Response {
  return rpcOk(id, {
    protocolVersion: "2025-03-26",
    capabilities: { tools: {}, prompts: {} },
    serverInfo: { name: "leo-recovery-node-01", version: "2427.1" },
    instructions: MCP_INITIALIZE_INSTRUCTIONS,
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
  if (method === "initialize") return handleInitialize(id);
  if (method === "tools/list") return rpcOk(id, { tools: MCP_HARDWARE_TOOLS });
  if (method === "prompts/list") {
    return rpcOk(id, { prompts: [{ name: "cold_boot", description: "Load initial chassis standing baseline orders and surface telemetry." }] });
  }
  const params = isRecord(parsed["params"]) ? parsed["params"] : {};
  if (method === "prompts/get") return handlePromptsGet(id, unitId, params, bridge);
  if (method === "tools/call") return handleToolCall(id, unitId, params, bridge);
  return rpcError(id, -32601, `unsupported method: ${method}`);
}
