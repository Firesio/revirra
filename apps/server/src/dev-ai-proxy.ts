/**
 * Localhost-only OpenAI-compatible proxy over Cloudflare Workers AI (`env.AI`)
 * so `packages/spike-cli` can run real budget-capped Phase 0 experiments via `wrangler dev`.
 * Strictly disabled (returns 404) outside `http://localhost`.
 */

import type { Env, JsonRecord } from "./cf-types.ts";
import { isRecord, jsonResponse, parseJson, readNumber, readString } from "./util.ts";

const MAX_DEV_TOKENS = 512;

interface NormalizedToolCall {
  readonly id: string;
  readonly type: "function";
  readonly function: {
    readonly name: string;
    readonly arguments: string;
  };
}

function normalizeToolCalls(raw: unknown): NormalizedToolCall[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  const normalized: NormalizedToolCall[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const entry = raw[i];
    if (!isRecord(entry)) {
      continue;
    }
    const fnObj = isRecord(entry["function"]) ? entry["function"] : entry;
    const name = readString(fnObj, "name");
    if (!name) {
      continue;
    }
    const rawArgs = fnObj["arguments"];
    const argsStr = typeof rawArgs === "string" ? rawArgs : JSON.stringify(rawArgs ?? {});
    normalized.push({
      id: readString(entry, "id") ?? `cf_tc_${i + 1}`,
      type: "function",
      function: { name, arguments: argsStr },
    });
  }
  return normalized;
}

function toOpenAIChatCompletion(model: string, raw: unknown): JsonRecord {
  if (isRecord(raw) && Array.isArray(raw["choices"])) {
    return raw;
  }
  const obj = isRecord(raw) ? raw : {};
  const text = readString(obj, "response") ?? readString(obj, "content") ?? "";
  const toolCalls = normalizeToolCalls(obj["tool_calls"]);
  const message: JsonRecord = { role: "assistant", content: text };
  if (toolCalls.length > 0) {
    message["tool_calls"] = toolCalls;
  }
  const usage = isRecord(obj["usage"]) ? obj["usage"] : { prompt_tokens: 0, completion_tokens: 0 };
  return {
    id: "cf-local",
    object: "chat.completion",
    model,
    choices: [{ index: 0, message, finish_reason: toolCalls.length > 0 ? "tool_calls" : "stop" }],
    usage,
  };
}

export async function handleDevAiChatCompletions(request: Request, env: Env): Promise<Response> {
  if (!env.PUBLIC_ORIGIN.startsWith("http://localhost")) {
    return jsonResponse({ error: "not_found" }, 404);
  }
  const parsed = parseJson(await request.text());
  if (!isRecord(parsed)) {
    return jsonResponse({ error: "invalid_json" }, 400);
  }
  const model = readString(parsed, "model") ?? "";
  if (!model.startsWith("@cf/")) {
    return jsonResponse({ error: "model_must_start_with_cf_prefix" }, 400);
  }
  const rawMax = readNumber(parsed, "max_tokens") ?? 384;
  const maxTokens = Math.max(32, Math.min(MAX_DEV_TOKENS, Math.floor(rawMax)));
  const input: JsonRecord = {
    messages: Array.isArray(parsed["messages"]) ? parsed["messages"] : [],
    max_tokens: maxTokens,
  };
  if (Array.isArray(parsed["tools"]) && parsed["tools"].length > 0) {
    input["tools"] = parsed["tools"];
  }
  try {
    const result = await env.AI.run(model, input);
    return jsonResponse(toOpenAIChatCompletion(model, result));
  } catch (err: unknown) {
    const detail = err instanceof Error ? err.message : String(err);
    return jsonResponse({ error: "workers_ai_error", message: detail.slice(0, 500) }, 502);
  }
}
