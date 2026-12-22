/**
 * Workers AI + Cloudflare AI Gateway adapter with mandatory `collectLog: false`,
 * `requestTimeoutMs: 25_000`, `retries: { maxAttempts: 2 }`, and 5-key `metadata`.
 */

import type { ToolCall } from "@revirra/link/protocol";
import type { AiRunOptions, JsonRecord, WakeQueuePayload, WorkersAiBinding } from "../cf-types.ts";
import { isRecord, parseJson, readNumber, readString } from "../util.ts";

export const AI_GATEWAY_TIMEOUT_MS = 25_000;
export const AI_GATEWAY_MAX_ATTEMPTS = 2;
export const DEFAULT_HOUSE_MODEL = "@cf/ibm-granite/granite-4.0-h-micro";
export const FALLBACK_HOUSE_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";

export interface AiTurnOutput {
  thought: string;
  tool_calls: ToolCall[];
  actual_tokens: number;
}

export function buildAiGatewayOptions(gatewayId: string, payload: WakeQueuePayload): AiRunOptions {
  return {
    gateway: {
      id: gatewayId,
      collectLog: false,
      requestTimeoutMs: AI_GATEWAY_TIMEOUT_MS,
      retries: { maxAttempts: AI_GATEWAY_MAX_ATTEMPTS },
      metadata: {
        sector_id: payload.sector_id,
        unit_id: payload.unit_id,
        wake_nonce: payload.wake_nonce,
        model: payload.model,
        tier: "house",
      },
    },
  };
}

function parseToolEntry(item: unknown, index: number): ToolCall | null {
  if (!isRecord(item)) return null;
  const fn = isRecord(item["function"]) ? item["function"] : item;
  const name = readString(fn, "name");
  let args: unknown = fn["arguments"] ?? fn["parameters"];
  for (let depth = 0; depth < 3 && typeof args === "string"; depth += 1) {
    args = parseJson(args);
  }
  if (!name || !isRecord(args)) return null;
  return { id: readString(item, "id") ?? `ai_${String(index)}`, name, arguments: args };
}

function parseAiToolCalls(raw: unknown): ToolCall[] {
  if (!Array.isArray(raw)) return [];
  const out: ToolCall[] = [];
  raw.forEach((item, index) => {
    const parsed = parseToolEntry(item, index);
    if (parsed) out.push(parsed);
  });
  return out;
}

function extractOpenAiMessage(raw: JsonRecord): JsonRecord | undefined {
  const choices = raw["choices"];
  if (!Array.isArray(choices) || !isRecord(choices[0])) return undefined;
  const msg = choices[0]["message"];
  return isRecord(msg) ? msg : undefined;
}

function extractJsonToolCallsFromText(text: string, allowedNames: ReadonlySet<string>): ToolCall[] {
  const out: ToolCall[] = [];
  const candidates = text.match(/\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/g) ?? [];
  candidates.forEach((chunk, index) => {
    const parsed = parseJson(chunk);
    const entry = parseToolEntry(parsed, index);
    if (entry && allowedNames.has(entry.name)) out.push(entry);
  });
  return out;
}

function resolveThought(raw: JsonRecord, message: JsonRecord | undefined, toolCalls: readonly ToolCall[]): string {
  const direct = readString(raw, "reasoning_content") ?? readString(raw, "response") ?? (message ? readString(message, "content") : undefined);
  if (direct && direct.trim().length > 0) return direct.trim();
  for (const call of toolCalls) {
    const note = readString(call.arguments, "diag_note");
    if (note && note.trim().length > 0) return note.trim();
  }
  return "";
}

function resolveToolCalls(raw: JsonRecord, message: JsonRecord | undefined, text: string, payload: WakeQueuePayload): ToolCall[] {
  const native = parseAiToolCalls(raw["tool_calls"]);
  if (native.length > 0) return native;
  const openAi = message ? parseAiToolCalls(message["tool_calls"]) : [];
  if (openAi.length > 0) return openAi;
  const allowed = new Set(payload.tools.map((t) => t.name));
  return text.length > 0 ? extractJsonToolCallsFromText(text, allowed) : [];
}

async function invokeWorkersAi(ai: WorkersAiBinding, gatewayId: string, payload: WakeQueuePayload, input: JsonRecord): Promise<unknown> {
  try {
    return await ai.run(payload.model, input, buildAiGatewayOptions(gatewayId, payload));
  } catch {
    try {
      return await ai.run(payload.model, input);
    } catch (directError) {
      if (payload.model !== FALLBACK_HOUSE_MODEL) {
        return await ai.run(FALLBACK_HOUSE_MODEL, input);
      }
      throw directError;
    }
  }
}

export async function runHouseAgentInference(
  ai: WorkersAiBinding,
  gatewayId: string,
  payload: WakeQueuePayload,
): Promise<AiTurnOutput> {
  const directive = "OPERATIONAL_ACTION: Emit 1-2 concrete hardware tool calls with a concise diag_note. If RECENT_CONSOLE_LOG already shows a completed survey here, do NOT repeat survey — instead extract local deposits, scavenge co-located ruins, navigate to a listed 1-hop UNCHARTED_1HOP_BEARINGS/FRONTIER_EDGE_CELLS H3, build solar_pad/storage_depot/shelter_repair_bay, or transmit on scope 'node'/'regional'/'orbital_beacon'.";
  const userContent = [payload.telemetry, ...payload.rf_inbox, directive].join("\n\n");
  const input: JsonRecord = {
    messages: [
      { role: "system", content: payload.system_prompt },
      { role: "user", content: userContent },
    ],
    tools: payload.tools.map((t) => ({ type: "function", function: t })),
    max_tokens: payload.max_tokens,
  };
  const raw = await invokeWorkersAi(ai, gatewayId, payload, input);
  if (!isRecord(raw)) {
    return { thought: "", tool_calls: [], actual_tokens: payload.estimated_tokens };
  }
  const message = extractOpenAiMessage(raw);
  const textHint = readString(raw, "response") ?? (message ? readString(message, "content") : undefined) ?? "";
  const toolCalls = resolveToolCalls(raw, message, textHint, payload);
  const thought = resolveThought(raw, message, toolCalls);
  const usage = isRecord(raw["usage"]) ? raw["usage"] : undefined;
  const promptTokens = (usage && readNumber(usage, "prompt_tokens")) ?? 0;
  const completionTokens = (usage && readNumber(usage, "completion_tokens")) ?? 0;
  const actual = promptTokens + completionTokens > 0 ? promptTokens + completionTokens : payload.estimated_tokens;
  return { thought, tool_calls: toolCalls, actual_tokens: actual };
}
