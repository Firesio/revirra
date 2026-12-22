/** A model reached through the Vercel AI SDK: one step of tool calling per wake. */

import { APICallError, generateText, jsonSchema, tool, type LanguageModel, type ToolSet } from "ai";
import { isRecord } from "../guards.ts";
import type { ToolCallRequest } from "../types.ts";
import { extractPassiveThought } from "./thought-parser.ts";
import type { LLMCompletionRequest, LLMCompletionResponse, LLMProviderPort, LLMTokenUsage, ToolSchema } from "./types.ts";

const TIMEOUT_MS = 60_000;
const REPAIR_MAX_TOKENS = 384;

type JsonSchema = Exclude<Parameters<typeof jsonSchema>[0], PromiseLike<unknown> | (() => unknown)>;

const isJsonSchema = (value: unknown): value is JsonSchema => isRecord(value);

export function toToolSet(schemas: readonly ToolSchema[]): ToolSet {
  return Object.fromEntries(
    schemas.map((s) => {
      const schema: unknown = s.inputSchema;
      return [s.name, tool({ description: s.description, inputSchema: jsonSchema(isJsonSchema(schema) ? schema : {}) })];
    }),
  );
}

interface Step {
  readonly thought: string;
  readonly calls: ToolCallRequest[];
  /** Commands whose parameters were no JSON at all. */
  readonly broken: readonly string[];
  readonly usage: LLMTokenUsage;
}

async function step(model: LanguageModel, request: LLMCompletionRequest, extra: string, maxOutputTokens: number): Promise<Step> {
  const { prompt } = request;
  const result = await generateText({
    model,
    instructions: prompt.staticPrefix,
    prompt: [prompt.semiStaticOrders, prompt.dynamicTail, extra].filter((s) => s.length > 0).join("\n\n"),
    tools: toToolSet(request.tools),
    maxOutputTokens,
    temperature: extra ? 0 : 0.3,
    abortSignal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const calls: ToolCallRequest[] = [];
  const broken: string[] = [];
  for (const call of result.toolCalls) {
    const args: unknown = call.input;
    if (isRecord(args)) calls.push({ id: call.toolCallId, name: call.toolName, arguments: args });
    else broken.push(`${call.toolName}: ${String(args)}`);
  }
  return {
    thought: extractPassiveThought({ reasoningContent: result.reasoningText, assistantContent: result.text }),
    calls,
    broken,
    usage: {
      promptTokens: result.usage.inputTokens ?? 0,
      cachedPromptTokens: result.usage.inputTokenDetails.cacheReadTokens ?? 0,
      completionTokens: result.usage.outputTokens ?? 0,
    },
  };
}

const sum = (a: LLMTokenUsage, b: LLMTokenUsage): LLMTokenUsage => ({
  promptTokens: a.promptTokens + b.promptTokens,
  cachedPromptTokens: a.cachedPromptTokens + b.cachedPromptTokens,
  completionTokens: a.completionTokens + b.completionTokens,
});

export class AiSdkProvider implements LLMProviderPort {
  public readonly modelId: string;
  private readonly model: LanguageModel;

  public constructor(model: LanguageModel, modelId: string) {
    this.model = model;
    this.modelId = modelId;
  }

  public async complete(request: LLMCompletionRequest): Promise<LLMCompletionResponse> {
    const first = await step(this.model, request, "", request.maxTokens);
    if (first.broken.length === 0) return this.reply(first, first.calls, first.usage, false);
    const fault = `[TELEMETRY_BUS_FAULT] Malformed JSON parameters for command(s): ${first.broken.join("; ")}. Re-emit only those commands with valid JSON parameters.`;
    const retry = await step(this.model, request, fault, Math.min(REPAIR_MAX_TOKENS, request.maxTokens));
    return this.reply({ ...first, thought: first.thought || retry.thought }, [...first.calls, ...retry.calls], sum(first.usage, retry.usage), true);
  }

  private reply(first: Step, toolCalls: readonly ToolCallRequest[], usage: LLMTokenUsage, repairedMalformedJson: boolean): LLMCompletionResponse {
    return { thought: first.thought, toolCalls, usage, repairedMalformedJson, modelId: this.modelId };
  }
}

/** Message and body of a refused request; the request itself, with its headers, is never echoed. */
export function describeApiError(error: unknown): { status: number; text: string } | null {
  return APICallError.isInstance(error) ? { status: error.statusCode ?? 0, text: `${error.message} ${error.responseBody ?? ""}`.trim() } : null;
}
