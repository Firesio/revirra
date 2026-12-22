/** One cheap call that shows whether a model is fit for the harness: does it call a tool in budget? */

import { generateText, type LanguageModel } from "ai";
import { describeApiError, toToolSet } from "./providers/ai-sdk.ts";
import { getToolSchemas } from "./tool-set.ts";
import type { ToolPreset } from "./types.ts";

export type EvalToolStatus =
  | "PASS"
  | "DEPRECATED_MODEL"
  | "CAPACITY_EXCEEDED"
  | "THINKING_TOKEN_RUNAWAY"
  | "RESPONSE_FORMAT_STRIPPED"
  | "INVALID_TOOL_CALL"
  | "HTTP_ERROR";

export interface EvalToolsConfig {
  readonly model: LanguageModel;
  readonly modelId: string;
  readonly preset?: ToolPreset;
  readonly maxTokensCap?: number;
}

export interface EvalToolsReport {
  readonly ok: boolean;
  readonly status: EvalToolStatus;
  readonly modelId: string;
  readonly httpStatus: number;
  readonly warnings: readonly string[];
  readonly toolCallCount: number;
  readonly completionTokens: number;
  readonly maxTokensSent: number;
  readonly detail: string;
}

const DEFAULT_MAX_TOKENS = 512;
const HARD_MAX_TOKENS_CEILING = 1024;
const STRIPPED_RESPONSE_FORMAT_PREFIXES = ["mistralai/"];

function detectStaticWarnings(modelId: string, bodyWarnings: readonly string[]): string[] {
  const warnings = [...bodyWarnings];
  const lower = modelId.toLowerCase();
  if (STRIPPED_RESPONSE_FORMAT_PREFIXES.some((p) => lower.startsWith(p))) {
    warnings.push(
      `Model ${modelId} matches known profile that strips response_format in AI SDK adapters.`,
    );
  }
  return warnings;
}

function buildReport(
  base: { modelId: string; httpStatus: number; maxTokensSent: number; warnings?: readonly string[] },
  outcome: { ok: boolean; status: EvalToolStatus; toolCallCount: number; completionTokens: number; detail: string },
): EvalToolsReport {
  return {
    ...outcome,
    modelId: base.modelId,
    httpStatus: base.httpStatus,
    warnings: base.warnings ?? [],
    maxTokensSent: base.maxTokensSent,
  };
}

function classifyHttpError(
  modelId: string,
  httpStatus: number,
  bodyText: string,
  maxTokensSent: number,
): EvalToolsReport {
  const lower = bodyText.toLowerCase();
  const base = { modelId, httpStatus, maxTokensSent };
  const snippet = bodyText.slice(0, 180);
  if (httpStatus === 410 || lower.includes("deprecated")) {
    return buildReport(base, {
      ok: false,
      status: "DEPRECATED_MODEL",
      toolCallCount: 0,
      completionTokens: 0,
      detail: `Model deprecated or retired (HTTP ${String(httpStatus)}): ${snippet}`,
    });
  }
  if (httpStatus === 429 || lower.includes("capacity temporarily exceeded")) {
    return buildReport(base, {
      ok: false,
      status: "CAPACITY_EXCEEDED",
      toolCallCount: 0,
      completionTokens: 0,
      detail: `Capacity or RPM cap hit (HTTP ${String(httpStatus)}): ${snippet}`,
    });
  }
  return buildReport(base, {
    ok: false,
    status: "HTTP_ERROR",
    toolCallCount: 0,
    completionTokens: 0,
    detail: `Unexpected HTTP ${String(httpStatus)}: ${snippet}`,
  });
}

interface Completion {
  readonly toolCallCount: number;
  readonly finishReason: string;
  readonly completionTokens: number;
  readonly content: string;
  readonly reasoning: string;
  readonly responseWarnings: readonly string[];
}

function isThinkingRunaway(parsed: Completion, maxTokensSent: number): boolean {
  return (
    parsed.toolCallCount === 0 &&
    (parsed.finishReason === "length" ||
      parsed.completionTokens >= maxTokensSent ||
      (parsed.reasoning.length > 0 && parsed.content.trim().length === 0))
  );
}

function validateParsedCompletion(
  modelId: string,
  httpStatus: number,
  maxTokensSent: number,
  parsed: Completion,
): EvalToolsReport {
  const warnings = detectStaticWarnings(modelId, parsed.responseWarnings);
  const strippedWarn = warnings.some((w) => w.toLowerCase().includes("response_format"));
  const base = { modelId, httpStatus, maxTokensSent, warnings };
  if (isThinkingRunaway(parsed, maxTokensSent)) {
    return buildReport(base, {
      ok: false,
      status: "THINKING_TOKEN_RUNAWAY",
      toolCallCount: 0,
      completionTokens: parsed.completionTokens,
      detail: `Exhausted completion budget (${String(parsed.completionTokens)}/${String(maxTokensSent)}) without emitting a tool call.`,
    });
  }
  if (parsed.toolCallCount === 0) {
    return buildReport(base, {
      ok: false,
      status: strippedWarn ? "RESPONSE_FORMAT_STRIPPED" : "INVALID_TOOL_CALL",
      toolCallCount: 0,
      completionTokens: parsed.completionTokens,
      detail: strippedWarn
        ? "Provider stripped response_format and emitted zero tool calls."
        : "Model returned zero structured tool_calls on hardware probe.",
    });
  }
  return buildReport(base, {
    ok: !strippedWarn,
    status: strippedWarn ? "RESPONSE_FORMAT_STRIPPED" : "PASS",
    toolCallCount: parsed.toolCallCount,
    completionTokens: parsed.completionTokens,
    detail: strippedWarn
      ? "Tool call parsed, but provider profile strips response_format."
      : `Contract probe passed (${String(parsed.toolCallCount)} tool call, ${String(parsed.completionTokens)} tokens).`,
  });
}

async function askProbe(config: EvalToolsConfig, maxOutputTokens: number): Promise<Completion> {
  const result = await generateText({
    model: config.model,
    instructions: "Archive-27 hardware diagnostic probe. Issue one survey tool call.",
    prompt: "Run survey(radius=1) on current H3 cell.",
    tools: toToolSet(getToolSchemas(config.preset ?? "basic").slice(0, 4)),
    maxOutputTokens,
    temperature: 0,
    maxRetries: 0,
  });
  return {
    toolCallCount: result.toolCalls.length,
    finishReason: result.finishReason,
    completionTokens: result.usage.outputTokens ?? 0,
    content: result.text,
    reasoning: result.reasoningText ?? "",
    responseWarnings: (result.warnings ?? []).map((w) => JSON.stringify(w)),
  };
}

export async function runEvalToolsProbe(config: EvalToolsConfig): Promise<EvalToolsReport> {
  const maxTokensSent = Math.min(HARD_MAX_TOKENS_CEILING, Math.max(64, config.maxTokensCap ?? DEFAULT_MAX_TOKENS));
  let completion: Completion;
  try {
    completion = await askProbe(config, maxTokensSent);
  } catch (error) {
    const api = describeApiError(error);
    if (!api) throw error;
    return classifyHttpError(config.modelId, api.status, api.text, maxTokensSent);
  }
  return validateParsedCompletion(config.modelId, 200, maxTokensSent, completion);
}
