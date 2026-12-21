/**
 * `LLMProviderPort` + OpenAI-compatible adapter (Ollama, OpenRouter, OpenAI, any
 * `/chat/completions` endpoint). The adapter only ever sends what the caller hands it:
 * no host clock, OS, username, environment or file content is added to a request.
 */

import { isRecord, parseJson, readArray, readNumber, readRecord, readString, type JsonRecord } from "./json.ts";
import type { TokenUsage, ToolSchema } from "./protocol.ts";

export interface RawToolCall {
  id: string;
  name: string;
  /** Raw JSON text as emitted by the model (may be malformed). */
  argumentsJson: string;
}

export type ChatMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string; toolCalls: RawToolCall[] }
  | { role: "tool"; toolCallId: string; content: string };

export interface LlmRequest {
  messages: ChatMessage[];
  tools: ToolSchema[];
  maxTokens: number;
}

export interface LlmCompletion {
  /** Visible assistant text. */
  content: string;
  /** Native reasoning (`reasoning_content` / `reasoning`), empty when absent. */
  reasoning: string;
  toolCalls: RawToolCall[];
  usage: TokenUsage;
}

export interface LLMProviderPort {
  complete(request: LlmRequest): Promise<LlmCompletion>;
}

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export interface OpenAiCompatOptions {
  baseUrl: string;
  model: string;
  apiKey?: string;
  requestTimeoutMs: number;
  fetchImpl: FetchLike;
}

function toWireMessage(message: ChatMessage): JsonRecord {
  switch (message.role) {
    case "assistant":
      return {
        role: "assistant",
        content: message.content,
        tool_calls: message.toolCalls.map((call) => ({
          id: call.id,
          type: "function",
          function: { name: call.name, arguments: call.argumentsJson },
        })),
      };
    case "tool":
      return { role: "tool", tool_call_id: message.toolCallId, content: message.content };
    default:
      return { role: message.role, content: message.content };
  }
}

function toWireTool(tool: ToolSchema): JsonRecord {
  return {
    type: "function",
    function: { name: tool.name, description: tool.description, parameters: tool.parameters },
  };
}

export function buildRequestBody(model: string, request: LlmRequest): JsonRecord {
  const body: JsonRecord = {
    model,
    messages: request.messages.map(toWireMessage),
    max_tokens: request.maxTokens,
    stream: false,
  };
  if (request.tools.length > 0) {
    body["tools"] = request.tools.map(toWireTool);
    body["tool_choice"] = "auto";
  }
  return body;
}

function parseToolCall(value: unknown, index: number): RawToolCall | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const fn = readRecord(value, "function");
  const name = fn ? readString(fn, "name") : undefined;
  if (!fn || !name) {
    return undefined;
  }
  const args = fn["arguments"];
  const argumentsJson = typeof args === "string" ? args : JSON.stringify(args ?? {});
  return { id: readString(value, "id") ?? `call_${index}`, name, argumentsJson };
}

function parseUsage(payload: JsonRecord): TokenUsage {
  const usage = readRecord(payload, "usage");
  const details = usage ? readRecord(usage, "prompt_tokens_details") : undefined;
  return {
    input_tokens: (usage && readNumber(usage, "prompt_tokens")) ?? 0,
    output_tokens: (usage && readNumber(usage, "completion_tokens")) ?? 0,
    cached_input_tokens: (details && readNumber(details, "cached_tokens")) ?? 0,
  };
}

export function parseCompletion(payload: unknown): LlmCompletion | undefined {
  if (!isRecord(payload)) {
    return undefined;
  }
  const choice = readArray(payload, "choices")?.[0];
  const message = isRecord(choice) ? readRecord(choice, "message") : undefined;
  if (!message) {
    return undefined;
  }
  const rawCalls = readArray(message, "tool_calls") ?? [];
  const toolCalls: RawToolCall[] = [];
  rawCalls.forEach((raw, index) => {
    const call = parseToolCall(raw, index);
    if (call) {
      toolCalls.push(call);
    }
  });
  return {
    content: readString(message, "content") ?? "",
    reasoning: readString(message, "reasoning_content") ?? readString(message, "reasoning") ?? "",
    toolCalls,
    usage: parseUsage(payload),
  };
}

export class OpenAiCompatProvider implements LLMProviderPort {
  private readonly options: OpenAiCompatOptions;

  constructor(options: OpenAiCompatOptions) {
    this.options = options;
  }

  async complete(request: LlmRequest): Promise<LlmCompletion> {
    const { baseUrl, model, apiKey, requestTimeoutMs, fetchImpl } = this.options;
    const headers: Record<string, string> = { "content-type": "application/json" };
    if (apiKey) {
      headers["authorization"] = `Bearer ${apiKey}`;
    }
    const response = await fetchImpl(`${baseUrl.replace(/\/+$/, "")}/chat/completions`, {
      method: "POST",
      headers,
      body: JSON.stringify(buildRequestBody(model, request)),
      signal: AbortSignal.timeout(requestTimeoutMs),
    });
    if (!response.ok) {
      throw new Error(`model endpoint returned HTTP ${response.status}`);
    }
    const completion = parseCompletion(parseJson(await response.text()));
    if (!completion) {
      throw new Error("model endpoint returned an unreadable completion");
    }
    return completion;
  }
}
