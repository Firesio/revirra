/**
 * What the endpoint offers one sponsor, as handlers on the SDK's low-level `Server`. Arguments are
 * checked here (D-45), not by the SDK, whose message does not name the right parameter.
 */

import { parseDeployRequest } from "@revirra/contract";
import { ProtocolError, ProtocolErrorCode, Server, type CallToolResult } from "@modelcontextprotocol/server";
import { readNumber, readString, type JsonRecord } from "../util.ts";
import { MAX_AWAIT_TELEMETRY_S, MAX_DIAG_NOTE_CHARS, MCP_TOOLS } from "./catalog-tools.ts";
import { findArgumentFault } from "./check-arguments.ts";
import { MCP_INITIALIZE_INSTRUCTIONS } from "./instructions.ts";
import { buildColdBootMessages, deployRefusal, formatRoster } from "./node-tools.ts";
import { formatDeltaBlock } from "./telemetry-block.ts";
import type { McpReply, McpWorldBridge, NodeBriefing } from "./types.ts";

/** Tools and briefing only change with a deployment, and are the same for every sponsor. */
const CACHE = { ttlMs: 3_600_000, cacheScope: "public" } as const;
const SERVER_INFO = { name: "leo-recovery-node-01", version: "2427.1" };
const PROMPTS = [{ name: "cold_boot", description: "Load your node's chassis, standing orders and surface status." }];
const NO_SIGNAL = "[CARRIER: NO_SIGNAL] surface uplink not ready; retry shortly";

const TOOLS = MCP_TOOLS.map((tool) => ({ ...tool, inputSchema: { ...tool.inputSchema, type: "object" as const } }));
const TOOLS_BY_NAME = new Map(MCP_TOOLS.map((tool) => [tool.name, tool]));

export interface McpSession {
  readonly sponsorId: string;
  readonly bridge: McpWorldBridge;
  /** Aborts when the caller hangs up. */
  readonly gone: AbortSignal;
}

const rejected = (message: string): ProtocolError => new ProtocolError(ProtocolErrorCode.InvalidParams, message);

const toolText = (text: string, isError = false): CallToolResult => ({ content: [{ type: "text", text }], ...(isError ? { isError } : {}) });

function replyResult(reply: McpReply): CallToolResult {
  if (!reply.ok) return toolText(reply.result, true);
  return toolText([reply.result, formatDeltaBlock(reply.delta)].filter((s) => s.length > 0).join("\n\n"));
}

/** The SDK sends an error's message to the agent, so what the world throws must not reach it. */
async function guarded<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof ProtocolError) throw error;
    console.error(error);
    throw new ProtocolError(ProtocolErrorCode.InternalError, NO_SIGNAL);
  }
}

/** Stops waiting once the caller is gone: nobody is left to read the answer. */
function untilGone<T>(work: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const gone = () => reject(rejected("[CARRIER: LOST] uplink closed"));
    if (signal.aborted) gone();
    else signal.addEventListener("abort", gone, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener("abort", gone));
  });
}

async function readNode({ sponsorId, bridge }: McpSession): Promise<NodeBriefing> {
  const node = await bridge.node(sponsorId);
  if (!node) throw new ProtocolError(ProtocolErrorCode.InternalError, NO_SIGNAL);
  return node;
}

async function callRoster({ sponsorId, bridge }: McpSession): Promise<CallToolResult> {
  const node = await bridge.node(sponsorId);
  return node ? toolText(formatRoster(node)) : toolText(NO_SIGNAL, true);
}

async function callDeploy({ sponsorId, bridge }: McpSession, args: JsonRecord): Promise<CallToolResult> {
  const parsed = parseDeployRequest(args);
  const outcome = parsed.ok ? await bridge.deploy(sponsorId, parsed.request) : parsed;
  return outcome.ok
    ? toolText(`[CMD_DONE] ${outcome.unit_id} touched down at h3:${outcome.h3_index}, ${outcome.place}${outcome.surroundings ? ` (${outcome.surroundings})` : ""}. Its first command returns complete telemetry.`)
    : toolText(deployRefusal(outcome.error), true);
}

async function callHardware({ sponsorId, bridge, gone }: McpSession, toolName: string, args: JsonRecord): Promise<CallToolResult> {
  const unitId = readString(args, "unit_id")?.trim() || undefined;
  if (toolName === "await_telemetry") {
    const waitS = readNumber(args, "max_wait_s") ?? MAX_AWAIT_TELEMETRY_S;
    return replyResult(await untilGone(bridge.awaitTelemetry(sponsorId, unitId, waitS), gone));
  }
  const diagNote = readString(args, "diag_note") || undefined;
  const ownArgs = Object.fromEntries(Object.entries(args).filter(([key]) => key !== "unit_id" && key !== "diag_note"));
  return replyResult(await bridge.execute(sponsorId, { unitId, toolName, args: ownArgs, diagNote }));
}

/** A remark that is too long or a wait beyond what a connection holds is cut, not refused: the work matters more. */
function trimArguments(args: JsonRecord): JsonRecord {
  const note = readString(args, "diag_note");
  const waitS = readNumber(args, "max_wait_s");
  return {
    ...args,
    ...(note === undefined ? {} : { diag_note: note.trim().slice(0, MAX_DIAG_NOTE_CHARS) }),
    ...(waitS === undefined ? {} : { max_wait_s: Math.min(MAX_AWAIT_TELEMETRY_S, Math.ceil(waitS)) }),
  };
}

async function callTool(session: McpSession, toolName: string, rawArgs: JsonRecord): Promise<CallToolResult> {
  const tool = TOOLS_BY_NAME.get(toolName);
  if (!tool) throw rejected(`[CMD_REJECTED] unknown hardware tool: ${toolName.slice(0, 60)}`);
  const args = trimArguments(rawArgs);
  const fault = findArgumentFault(args, tool.inputSchema);
  if (fault) return toolText(`[CMD_REJECTED] ${toolName}: ${fault}`, true);
  if (toolName === "list_chassis") return callRoster(session);
  if (toolName === "deploy_chassis") return callDeploy(session, args);
  return callHardware(session, toolName, args);
}

export function buildMcpServer(session: McpSession): Server {
  const server = new Server(SERVER_INFO, {
    capabilities: { tools: {}, prompts: {} },
    instructions: MCP_INITIALIZE_INSTRUCTIONS,
    cacheHints: { "tools/list": CACHE, "prompts/list": CACHE, "server/discover": CACHE },
  });
  server.setRequestHandler("tools/list", () => ({ tools: TOOLS }));
  server.setRequestHandler("tools/call", ({ params }) => guarded(() => callTool(session, params.name, params.arguments ?? {})));
  server.setRequestHandler("prompts/list", () => ({ prompts: PROMPTS }));
  server.setRequestHandler("prompts/get", ({ params }) => guarded(async () => {
    if (params.name !== "cold_boot") throw rejected(`[CMD_REJECTED] unknown prompt: ${params.name.slice(0, 60)}`);
    return { description: PROMPTS[0]?.description, messages: buildColdBootMessages(await readNode(session)) };
  }));
  return server;
}
