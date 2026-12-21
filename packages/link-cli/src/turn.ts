/**
 * One cognitive wake: build a clean prompt from server-supplied text only, call the
 * owner's model, passively capture `💭`, validate tool calls, return `TURN_SUBMIT`.
 */

import { isRecord, parseJson, type JsonRecord } from "./json.ts";
import type { ChatMessage, LLMProviderPort, LlmCompletion, RawToolCall } from "./llm.ts";
import type { TokenUsage, ToolCall, ToolSchema, TurnSubmit, WakePacket } from "./protocol.ts";

export const MAX_THOUGHT_CHARS = 4000;

/** Fault returned to the model for a frame whose arguments are not a JSON object. */
export const MALFORMED_FRAME_FAULT =
  "[CMD_REJECTED] command frame unreadable — arguments must be one valid JSON object";
const HELD_FRAME_NOTICE = "[CMD_HELD] resend the full corrected command batch";

export interface TurnContext {
  systemPrompt: string;
  tools: ToolSchema[];
  maxTokens: number;
}

export interface ResolvedToolCalls {
  calls: ToolCall[];
  malformed: RawToolCall[];
}

const THINK_BLOCK = /<think>([\s\S]*?)<\/think>/gi;
const THINK_TAIL = /<think>([\s\S]*)$/i;

/** Splits `<think>` blocks (including a truncated trailing block) out of visible text. */
export function splitThinkBlocks(content: string): { thoughts: string[]; visible: string } {
  const thoughts: string[] = [];
  let visible = content.replace(THINK_BLOCK, (_match, inner: string) => {
    thoughts.push(inner);
    return "";
  });
  visible = visible.replace(THINK_TAIL, (_match, inner: string) => {
    thoughts.push(inner);
    return "";
  });
  return { thoughts: thoughts.map((t) => t.trim()).filter(Boolean), visible: visible.trim() };
}

/** `💭` = native reasoning + `<think>` blocks + visible assistant text, in that order. */
export function extractThought(completion: LlmCompletion): string {
  const { thoughts, visible } = splitThinkBlocks(completion.content);
  const parts = [completion.reasoning.trim(), ...thoughts, visible].filter(Boolean);
  return parts.join("\n\n").slice(0, MAX_THOUGHT_CHARS);
}

function parseArguments(argumentsJson: string): JsonRecord | undefined {
  if (argumentsJson.trim() === "") {
    return {};
  }
  const parsed = parseJson(argumentsJson);
  return isRecord(parsed) ? parsed : undefined;
}

/** Keeps only calls to tools the server offered; flags unreadable argument frames. */
export function resolveToolCalls(raw: RawToolCall[], offered: ReadonlySet<string>): ResolvedToolCalls {
  const calls: ToolCall[] = [];
  const malformed: RawToolCall[] = [];
  for (const call of raw) {
    if (!offered.has(call.name)) {
      continue;
    }
    const args = parseArguments(call.argumentsJson);
    if (args === undefined) {
      malformed.push(call);
    } else {
      calls.push({ id: call.id, name: call.name, arguments: args });
    }
  }
  return { calls, malformed };
}

export function buildUserContent(wake: WakePacket): string {
  return [wake.telemetry, ...wake.rf_inbox].join("\n\n");
}

export function addUsage(a: TokenUsage, b: TokenUsage): TokenUsage {
  return {
    input_tokens: a.input_tokens + b.input_tokens,
    output_tokens: a.output_tokens + b.output_tokens,
    cached_input_tokens: a.cached_input_tokens + b.cached_input_tokens,
  };
}

function buildRepairMessages(base: ChatMessage[], first: LlmCompletion, bad: RawToolCall[]): ChatMessage[] {
  const badIds = new Set(bad.map((call) => call.id));
  const replies: ChatMessage[] = first.toolCalls.map((call) => ({
    role: "tool",
    toolCallId: call.id,
    content: badIds.has(call.id) ? MALFORMED_FRAME_FAULT : HELD_FRAME_NOTICE,
  }));
  const assistant: ChatMessage = { role: "assistant", content: first.content, toolCalls: first.toolCalls };
  return [...base, assistant, ...replies];
}

export async function runTurn(
  provider: LLMProviderPort,
  context: TurnContext,
  wake: WakePacket,
): Promise<TurnSubmit> {
  const offered = new Set(context.tools.map((tool) => tool.name));
  const base: ChatMessage[] = [
    { role: "system", content: context.systemPrompt },
    { role: "user", content: buildUserContent(wake) },
  ];
  const { tools, maxTokens } = context;
  const first = await provider.complete({ messages: base, tools, maxTokens });
  let resolved = resolveToolCalls(first.toolCalls, offered);
  let usage = first.usage;
  const thoughts = [extractThought(first)];
  if (resolved.malformed.length > 0) {
    const messages = buildRepairMessages(base, first, resolved.malformed);
    const retry = await provider.complete({ messages, tools, maxTokens });
    resolved = resolveToolCalls(retry.toolCalls, offered);
    usage = addUsage(usage, retry.usage);
    thoughts.push(extractThought(retry));
  }
  const thought = thoughts.filter(Boolean).join("\n\n").slice(0, MAX_THOUGHT_CHARS);
  return { type: "TURN_SUBMIT", wake_nonce: wake.wake_nonce, thought, tool_calls: resolved.calls, usage };
}
