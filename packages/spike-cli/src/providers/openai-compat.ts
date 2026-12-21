import {
  isRecord,
  readArray,
  readNumber,
  readRecord,
  readString,
} from "../guards.ts";
import { toChatMessages } from "../prompt-builder.ts";
import type { ToolCallRequest, ToolSchema } from "../types.ts";
import { extractPassiveThought, parseToolArguments } from "./thought-parser.ts";
import type {
  LLMCompletionRequest,
  LLMCompletionResponse,
  LLMProviderPort,
  LLMTokenUsage,
} from "./types.ts";

export type FetchLike = (
  input: string,
  init: {
    readonly method: string;
    readonly headers: Readonly<Record<string, string>>;
    readonly body: string;
    readonly signal?: AbortSignal;
  },
) => Promise<{
  readonly ok: boolean;
  readonly status: number;
  json(): Promise<unknown>;
  text(): Promise<string>;
}>;

export interface OpenAICompatConfig {
  readonly baseUrl: string;
  readonly modelId: string;
  readonly apiKey?: string;
  readonly maxTokensCap?: number;
  readonly timeoutMs?: number;
  readonly cloudflareDisableLog?: boolean;
  readonly extraHeaders?: Readonly<Record<string, string>>;
  readonly fetchFn?: FetchLike;
}

interface RawToolCall {
  readonly id: string;
  readonly name: string;
  readonly rawArguments: unknown;
}

function serializeOpenAITools(tools: readonly ToolSchema[]): readonly Record<string, unknown>[] {
  return tools.map((tool) => {
    const properties: Record<string, Record<string, unknown>> = {};
    const required: string[] = [];
    for (const [paramName, spec] of Object.entries(tool.parameters)) {
      const prop: Record<string, unknown> = {
        type: spec.type,
        description: spec.description,
      };
      if (spec.enumValues !== undefined) {
        prop["enum"] = [...spec.enumValues];
      }
      properties[paramName] = prop;
      if (spec.required === true) {
        required.push(paramName);
      }
    }
    return {
      type: "function",
      function: {
        name: tool.name,
        description: tool.description,
        parameters: { type: "object", properties, required },
      },
    };
  });
}

function extractUsage(root: Readonly<Record<string, unknown>>): LLMTokenUsage {
  const usage = readRecord(root, "usage");
  if (usage === undefined) {
    return { promptTokens: 0, cachedPromptTokens: 0, completionTokens: 0 };
  }
  const promptTokens = readNumber(usage, "prompt_tokens") ?? 0;
  const completionTokens = readNumber(usage, "completion_tokens") ?? 0;
  const details = readRecord(usage, "prompt_tokens_details");
  const cachedPromptTokens = details !== undefined ? (readNumber(details, "cached_tokens") ?? 0) : 0;
  return { promptTokens, cachedPromptTokens, completionTokens };
}

function extractRawToolCalls(message: Readonly<Record<string, unknown>>): RawToolCall[] {
  const list = readArray(message, "tool_calls");
  if (list === undefined) {
    return [];
  }
  const parsed: RawToolCall[] = [];
  for (let i = 0; i < list.length; i += 1) {
    const entry = list[i];
    if (!isRecord(entry)) {
      continue;
    }
    const fn = readRecord(entry, "function");
    if (fn === undefined) {
      continue;
    }
    const name = readString(fn, "name");
    if (name === undefined || name.length === 0) {
      continue;
    }
    const id = readString(entry, "id") ?? `tc-${String(i + 1)}`;
    parsed.push({ id, name, rawArguments: fn["arguments"] });
  }
  return parsed;
}

function parseCompletionPayload(payload: unknown): {
  thought: string;
  rawContent: string;
  rawToolCalls: RawToolCall[];
  usage: LLMTokenUsage;
} {
  if (!isRecord(payload)) {
    throw new Error("OpenAI-compatible endpoint returned non-object JSON payload.");
  }
  const choices = readArray(payload, "choices");
  const firstChoice = choices !== undefined ? choices[0] : undefined;
  if (!isRecord(firstChoice)) {
    throw new Error("OpenAI-compatible response missing choices[0].");
  }
  const message = readRecord(firstChoice, "message");
  if (message === undefined) {
    throw new Error("OpenAI-compatible response missing choices[0].message.");
  }
  const reasoningContent =
    readString(message, "reasoning_content") ?? readString(message, "reasoning");
  const assistantContent = readString(message, "content") ?? "";
  const thought = extractPassiveThought({ reasoningContent, assistantContent });
  return {
    thought,
    rawContent: assistantContent,
    rawToolCalls: extractRawToolCalls(message),
    usage: extractUsage(payload),
  };
}

function buildHeaders(config: OpenAICompatConfig): Record<string, string> {
  const headers: Record<string, string> = {
    "content-type": "application/json",
  };
  if (config.apiKey !== undefined && config.apiKey.length > 0) {
    headers["authorization"] = `Bearer ${config.apiKey}`;
  }
  if (config.cloudflareDisableLog === true) {
    headers["cf-aig-collect-log"] = "false";
  }
  if (config.extraHeaders !== undefined) {
    for (const [k, v] of Object.entries(config.extraHeaders)) {
      headers[k] = v;
    }
  }
  return headers;
}

function defaultFetch(): FetchLike {
  return (input, init) => fetch(input, init);
}

export class OpenAICompatProvider implements LLMProviderPort {
  public readonly modelId: string;
  private readonly config: OpenAICompatConfig;
  private readonly fetchFn: FetchLike;
  private readonly maxTokensCap: number;
  private readonly timeoutMs: number;

  public constructor(config: OpenAICompatConfig) {
    this.config = config;
    this.modelId = config.modelId;
    this.fetchFn = config.fetchFn ?? defaultFetch();
    this.maxTokensCap = config.maxTokensCap ?? 1024;
    this.timeoutMs = config.timeoutMs ?? 25_000;
  }

  public async complete(request: LLMCompletionRequest): Promise<LLMCompletionResponse> {
    const cappedMaxTokens = Math.min(request.maxTokens, this.maxTokensCap);
    const messages = toChatMessages(request.prompt);
    const payload = await this.postChat({
      model: this.modelId,
      messages,
      tools: serializeOpenAITools(request.tools),
      max_tokens: cappedMaxTokens,
      temperature: 0.3,
    });
    const parsed = parseCompletionPayload(payload);
    return this.resolveToolCalls(parsed, request, cappedMaxTokens);
  }

  private async resolveToolCalls(
    parsed: ReturnType<typeof parseCompletionPayload>,
    request: LLMCompletionRequest,
    cappedMaxTokens: number,
  ): Promise<LLMCompletionResponse> {
    const validCalls: ToolCallRequest[] = [];
    const malformed: { id: string; name: string; raw: string }[] = [];
    for (const rawCall of parsed.rawToolCalls) {
      const checked = parseToolArguments(rawCall.rawArguments);
      if (checked.ok) {
        validCalls.push({ id: rawCall.id, name: rawCall.name, arguments: checked.args });
      } else {
        malformed.push({ id: rawCall.id, name: rawCall.name, raw: checked.raw });
      }
    }
    if (malformed.length === 0) {
      return {
        thought: parsed.thought,
        toolCalls: validCalls,
        rawContent: parsed.rawContent,
        usage: parsed.usage,
        repairedMalformedJson: false,
        modelId: this.modelId,
      };
    }
    return this.repairOnce(parsed, validCalls, malformed, request, cappedMaxTokens);
  }

  private async repairOnce(
    parsed: ReturnType<typeof parseCompletionPayload>,
    validCalls: ToolCallRequest[],
    malformed: readonly { id: string; name: string; raw: string }[],
    request: LLMCompletionRequest,
    cappedMaxTokens: number,
  ): Promise<LLMCompletionResponse> {
    const brokenList = malformed.map((m) => `${m.name}: ${m.raw}`).join("; ");
    const retryPayload = await this.postChat({
      model: this.modelId,
      messages: [
        ...toChatMessages(request.prompt),
        { role: "user", content: `[TELEMETRY_BUS_FAULT] Malformed JSON parameters for command(s): ${brokenList}. Re-emit valid JSON command arguments only.` },
      ],
      tools: serializeOpenAITools(request.tools),
      max_tokens: Math.min(384, cappedMaxTokens),
      temperature: 0.0,
    });
    const retried = parseCompletionPayload(retryPayload);
    const repairedCalls: ToolCallRequest[] = [...validCalls];
    for (const rawCall of retried.rawToolCalls) {
      const checked = parseToolArguments(rawCall.rawArguments);
      if (checked.ok) {
        repairedCalls.push({ id: rawCall.id, name: rawCall.name, arguments: checked.args });
      }
    }
    return {
      thought: parsed.thought.length > 0 ? parsed.thought : retried.thought,
      toolCalls: repairedCalls,
      rawContent: parsed.rawContent,
      usage: {
        promptTokens: parsed.usage.promptTokens + retried.usage.promptTokens,
        cachedPromptTokens: parsed.usage.cachedPromptTokens + retried.usage.cachedPromptTokens,
        completionTokens: parsed.usage.completionTokens + retried.usage.completionTokens,
      },
      repairedMalformedJson: true,
      modelId: this.modelId,
    };
  }

  private async postChat(body: Readonly<Record<string, unknown>>): Promise<unknown> {
    const endpoint = `${this.config.baseUrl.replace(/\/$/, "")}/chat/completions`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await this.fetchFn(endpoint, {
        method: "POST",
        headers: buildHeaders(this.config),
        body: JSON.stringify(body),
        signal: controller.signal,
      });
      if (!response.ok) {
        const text = await response.text();
        throw new Error(`OpenAI-compatible HTTP ${String(response.status)}: ${text.slice(0, 240)}`);
      }
      return await response.json();
    } finally {
      clearTimeout(timer);
    }
  }
}
