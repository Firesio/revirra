/**
 * Wire protocol between `@revirra/link` (Agent Owner CLI) and the sector's
 * Hibernatable Agent WebSocket (docs/engineering/runtime-and-patterns.md §4.2).
 *
 * This file is dependency-free and is imported by both `packages/link-cli` and
 * `apps/server` (as `@revirra/link/protocol`), so both ends share one set of types.
 *
 * Frames are JSON text. Server -> client: WELCOME, WAKE_PACKET, ERROR.
 * Client -> server: TURN_SUBMIT.
 */

import {
  isRecord,
  parseJson,
  readArray,
  readNumber,
  readRecord,
  readString,
  toStringArray,
  type JsonRecord,
} from "./json.ts";

export const PROTOCOL_VERSION = 1;

/** Upgrade path; the unit is passed as `?unit=<unit_id>`. */
export const AGENT_SOCKET_PATH = "/ws/agent";

/** Application close codes (Workers allow 4000-4999). Both are terminal for the CLI. */
export const CLOSE_UNAUTHORIZED = 4401;
export const CLOSE_SUPERSEDED = 4409;

export interface ToolSchema {
  name: string;
  description: string;
  /** JSON Schema object describing the tool arguments. */
  parameters: JsonRecord;
}

/** First frame after upgrade: static prompt prefix + tool schemas for this unit. */
export interface WelcomeMessage {
  type: "WELCOME";
  protocol_version: number;
  unit_id: string;
  /** Static cold-boot header + engineering reference + MISSION_ORDERS (cache-first prefix). */
  system_prompt: string;
  tools: ToolSchema[];
}

/** One cognitive wake. `rf_inbox` entries are already fenced `<untrusted_rf>` strings. */
export interface WakePacket {
  type: "WAKE_PACKET";
  /** `"{agent_id}:{subtick}"`; stale or duplicate nonces are discarded by the Command Gate. */
  wake_nonce: string;
  telemetry: string;
  rf_inbox: string[];
  /** Optional per-wake system prompt or tool schema override if WELCOME was omitted. */
  system_prompt?: string;
  tools?: ToolSchema[];
}

export interface ServerErrorMessage {
  type: "ERROR";
  code: string;
  message: string;
}

export type ServerMessage = WelcomeMessage | WakePacket | ServerErrorMessage;

export interface ToolCall {
  id: string;
  name: string;
  arguments: JsonRecord;
}

export interface TokenUsage {
  input_tokens: number;
  output_tokens: number;
  cached_input_tokens: number;
}

/** Reply to a WAKE_PACKET: passive `💭` plus 0..N validated tool calls. */
export interface TurnSubmit {
  type: "TURN_SUBMIT";
  wake_nonce: string;
  thought: string;
  tool_calls: ToolCall[];
  usage: TokenUsage;
}

export type ClientMessage = TurnSubmit;

export type ParseResult<T> = { ok: true; value: T } | { ok: false; error: string };

export function agentSocketTag(unitId: string): string {
  return `agent:${unitId}`;
}

export function agentAuthHeader(token: string): string {
  return `Bearer ${token}`;
}

export function buildAgentSocketUrl(baseUrl: string, unitId: string): string {
  const url = new URL(baseUrl);
  url.pathname = AGENT_SOCKET_PATH;
  url.search = "";
  url.searchParams.set("unit", unitId);
  return url.toString();
}

export function serializeClientMessage(message: ClientMessage): string {
  return JSON.stringify(message);
}

function fail<T>(error: string): ParseResult<T> {
  return { ok: false, error };
}

function parseTool(value: unknown): ToolSchema | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const name = readString(value, "name");
  const description = readString(value, "description");
  const parameters = readRecord(value, "parameters");
  if (name === undefined || description === undefined || parameters === undefined) {
    return undefined;
  }
  return { name, description, parameters };
}

function parseTools(rawTools: unknown[]): ToolSchema[] | undefined {
  const tools: ToolSchema[] = [];
  for (const raw of rawTools) {
    const tool = parseTool(raw);
    if (!tool) {
      return undefined;
    }
    tools.push(tool);
  }
  return tools;
}

function parseWelcome(record: JsonRecord): ParseResult<WelcomeMessage> {
  const version = readNumber(record, "protocol_version");
  const unitId = readString(record, "unit_id");
  const systemPrompt = readString(record, "system_prompt");
  const rawTools = readArray(record, "tools");
  if (version === undefined || unitId === undefined || systemPrompt === undefined || !rawTools) {
    return fail("WELCOME is missing protocol_version, unit_id, system_prompt or tools");
  }
  const tools = parseTools(rawTools);
  if (!tools) {
    return fail("WELCOME contains a malformed tool schema");
  }
  return {
    ok: true,
    value: { type: "WELCOME", protocol_version: version, unit_id: unitId, system_prompt: systemPrompt, tools },
  };
}

function parseWake(record: JsonRecord): ParseResult<WakePacket> {
  const nonce = readString(record, "wake_nonce");
  const telemetry = readString(record, "telemetry");
  const rawInbox = readArray(record, "rf_inbox");
  const inbox = rawInbox ? toStringArray(rawInbox) : undefined;
  if (!nonce || telemetry === undefined || inbox === undefined) {
    return fail("WAKE_PACKET needs wake_nonce, telemetry and a string[] rf_inbox");
  }
  const systemPrompt = readString(record, "system_prompt");
  const rawTools = readArray(record, "tools");
  const tools = rawTools ? parseTools(rawTools) : undefined;
  if (rawTools && !tools) {
    return fail("WAKE_PACKET contains a malformed tool schema");
  }
  const wake: WakePacket = { type: "WAKE_PACKET", wake_nonce: nonce, telemetry, rf_inbox: inbox };
  if (systemPrompt !== undefined) {
    wake.system_prompt = systemPrompt;
  }
  if (tools !== undefined) {
    wake.tools = tools;
  }
  return { ok: true, value: wake };
}

function parseServerError(record: JsonRecord): ParseResult<ServerErrorMessage> {
  const code = readString(record, "code");
  const message = readString(record, "message");
  if (code === undefined || message === undefined) {
    return fail("ERROR needs code and message");
  }
  return { ok: true, value: { type: "ERROR", code, message } };
}

export function parseServerMessage(raw: string): ParseResult<ServerMessage> {
  const json = parseJson(raw);
  if (!isRecord(json)) {
    return fail("frame is not a JSON object");
  }
  switch (readString(json, "type")) {
    case "WELCOME":
      return parseWelcome(json);
    case "WAKE_PACKET":
      return parseWake(json);
    case "ERROR":
      return parseServerError(json);
    default:
      return fail("unknown frame type");
  }
}
