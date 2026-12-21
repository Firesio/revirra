import { isRecord, readNumber, readString } from "./guards.ts";
import type { FetchLike } from "./providers/openai-compat.ts";
import { getToolSchemas } from "./tool-schemas.ts";
import type { ToolPreset, ToolSchema } from "./types.ts";

export type EvalToolStatus =
  | "PASS"
  | "DEPRECATED_MODEL"
  | "CAPACITY_EXCEEDED"
  | "THINKING_TOKEN_RUNAWAY"
  | "RESPONSE_FORMAT_STRIPPED"
  | "INVALID_TOOL_CALL"
  | "HTTP_ERROR";

export interface EvalToolsConfig {
  readonly baseUrl: string;
  readonly modelId: string;
  readonly apiKey?: string;
  readonly preset?: ToolPreset;
  readonly maxTokensCap?: number;
  readonly requestTimeoutMs?: number;
  readonly fetchImpl?: FetchLike;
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
const STRIPPED_RESPONSE_FORMAT_PREFIXES = ["@cf/mistralai/", "mistralai/"];

function buildOpenAiTools(schemas: readonly ToolSchema[]): readonly Record<string, unknown>[] {
  return schemas.slice(0, 4).map((s) => ({
    type: "function",
    function: {
      name: s.name,
      description: s.description,
      parameters: {
        type: "object",
        properties: Object.fromEntries(
          Object.entries(s.parameters).map(([k, p]) => [
            k,
            { type: p.type, description: p.description },
          ]),
        ),
        required: Object.entries(s.parameters)
          .filter(([, p]) => p.required === true)
          .map(([k]) => k),
      },
    },
  }));
}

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
  if (httpStatus === 410 || bodyText.includes("5028") || lower.includes("deprecated")) {
    return buildReport(base, {
      ok: false,
      status: "DEPRECATED_MODEL",
      toolCallCount: 0,
      completionTokens: 0,
      detail: `Model deprecated or retired (HTTP ${String(httpStatus)} / 5028): ${snippet}`,
    });
  }
  if (httpStatus === 429 || bodyText.includes("3040") || lower.includes("capacity temporarily exceeded")) {
    return buildReport(base, {
      ok: false,
      status: "CAPACITY_EXCEEDED",
      toolCallCount: 0,
      completionTokens: 0,
      detail: `Capacity or RPM cap hit (HTTP ${String(httpStatus)} / 3040): ${snippet}`,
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

function parseCompletionPayload(
  raw: unknown,
): {
  toolCalls: readonly unknown[];
  finishReason: string;
  completionTokens: number;
  content: string;
  reasoning: string;
  responseWarnings: string[];
} {
  const root = isRecord(raw) ? raw : {};
  const choices = Array.isArray(root["choices"]) ? root["choices"] : [];
  const first = isRecord(choices[0]) ? choices[0] : {};
  const msg = isRecord(first["message"]) ? first["message"] : {};
  const usage = isRecord(root["usage"]) ? root["usage"] : {};
  const rawWarnings = Array.isArray(root["warnings"]) ? root["warnings"] : [];
  const responseWarnings = rawWarnings.filter((w): w is string => typeof w === "string");
  return {
    toolCalls: Array.isArray(msg["tool_calls"]) ? msg["tool_calls"] : [],
    finishReason: readString(first, "finish_reason") ?? "",
    completionTokens: readNumber(usage, "completion_tokens") ?? 0,
    content: readString(msg, "content") ?? "",
    reasoning: readString(msg, "reasoning_content") ?? "",
    responseWarnings,
  };
}

function isThinkingRunaway(
  parsed: ReturnType<typeof parseCompletionPayload>,
  maxTokensSent: number,
): boolean {
  return (
    parsed.toolCalls.length === 0 &&
    (parsed.finishReason === "length" ||
      parsed.completionTokens >= maxTokensSent ||
      (parsed.reasoning.length > 0 && parsed.content.trim().length === 0))
  );
}

function validateParsedCompletion(
  modelId: string,
  httpStatus: number,
  maxTokensSent: number,
  raw: unknown,
): EvalToolsReport {
  const parsed = parseCompletionPayload(raw);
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
  if (parsed.toolCalls.length === 0) {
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
    toolCallCount: parsed.toolCalls.length,
    completionTokens: parsed.completionTokens,
    detail: strippedWarn
      ? "Tool call parsed, but provider profile strips response_format."
      : `Contract probe passed (${String(parsed.toolCalls.length)} tool call, ${String(parsed.completionTokens)} tokens).`,
  });
}

function buildProbeHeaders(apiKey: string | undefined): Record<string, string> {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    "cf-aig-collect-log": "false",
  };
  if (apiKey !== undefined && apiKey.length > 0) {
    headers["authorization"] = `Bearer ${apiKey}`;
  }
  return headers;
}

export async function runEvalToolsProbe(config: EvalToolsConfig): Promise<EvalToolsReport> {
  const fetchFn: FetchLike = config.fetchImpl ?? globalThis.fetch;
  const maxTokensSent = Math.min(
    HARD_MAX_TOKENS_CEILING,
    Math.max(64, config.maxTokensCap ?? DEFAULT_MAX_TOKENS),
  );
  const schemas = getToolSchemas(config.preset ?? "basic");
  const body = {
    model: config.modelId,
    max_tokens: maxTokensSent,
    temperature: 0,
    tools: buildOpenAiTools(schemas),
    tool_choice: "auto",
    messages: [
      { role: "system", content: "Archive-27 hardware diagnostic probe. Issue one survey tool call." },
      { role: "user", content: "Run survey(radius=1) on current H3 cell." },
    ],
  };
  const url = `${config.baseUrl.replace(/\/+$/, "")}/chat/completions`;
  const resp = await fetchFn(url, {
    method: "POST",
    headers: buildProbeHeaders(config.apiKey),
    body: JSON.stringify(body),
  });
  if (!resp.ok) {
    return classifyHttpError(config.modelId, resp.status, await resp.text(), maxTokensSent);
  }
  return validateParsedCompletion(config.modelId, resp.status, maxTokensSent, await resp.json());
}
