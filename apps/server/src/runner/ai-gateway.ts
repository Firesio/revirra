/**
 * Workers AI + Cloudflare AI Gateway adapter with mandatory `collectLog: false`,
 * `requestTimeoutMs: 25_000`, `retries: { maxAttempts: 2 }`, and 5-key `metadata`.
 */

import type { ToolCall } from "@revirra/link/protocol";
import type { AiRunOptions, JsonRecord, WakeQueuePayload, WorkersAiBinding } from "../cf-types.ts";
import { isRecord, parseJson, readNumber, readString } from "../util.ts";

export const AI_GATEWAY_TIMEOUT_MS = 25_000;
export const AI_GATEWAY_MAX_ATTEMPTS = 2;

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

function parseAiToolCalls(raw: unknown): ToolCall[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const out: ToolCall[] = [];
  raw.forEach((item, index) => {
    if (!isRecord(item)) {
      return;
    }
    const name = readString(item, "name");
    const rawArgs = item["arguments"];
    const args = isRecord(rawArgs) ? rawArgs : typeof rawArgs === "string" ? parseJson(rawArgs) : undefined;
    if (name && isRecord(args)) {
      out.push({ id: readString(item, "id") ?? `ai_${index}`, name, arguments: args });
    }
  });
  return out;
}

export async function runHouseAgentInference(
  ai: WorkersAiBinding,
  gatewayId: string,
  payload: WakeQueuePayload,
): Promise<AiTurnOutput> {
  const userContent = [payload.telemetry, ...payload.rf_inbox].join("\n\n");
  const input: JsonRecord = {
    messages: [
      { role: "system", content: payload.system_prompt },
      { role: "user", content: userContent },
    ],
    tools: payload.tools.map((t) => ({ type: "function", function: t })),
    max_tokens: payload.max_tokens,
  };
  const raw = await ai.run(payload.model, input, buildAiGatewayOptions(gatewayId, payload));
  if (!isRecord(raw)) {
    return { thought: "", tool_calls: [], actual_tokens: payload.estimated_tokens };
  }
  const thought = readString(raw, "reasoning_content") ?? readString(raw, "response") ?? "";
  const toolCalls = parseAiToolCalls(raw["tool_calls"]);
  const usage = isRecord(raw["usage"]) ? raw["usage"] : undefined;
  const promptTokens = (usage && readNumber(usage, "prompt_tokens")) ?? 0;
  const completionTokens = (usage && readNumber(usage, "completion_tokens")) ?? 0;
  const actual = promptTokens + completionTokens > 0 ? promptTokens + completionTokens : payload.estimated_tokens;
  return { thought, tool_calls: toolCalls, actual_tokens: actual };
}
