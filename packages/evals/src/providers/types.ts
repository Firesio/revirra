import type { PromptBundle } from "../prompt.ts";
import type { McpToolDefinition } from "../game.ts";
import type { ToolCallRequest, ToolPreset } from "../types.ts";

export type ToolSchema = McpToolDefinition;

export interface LLMCompletionRequest {
  readonly unitId: string;
  readonly callsign: string;
  readonly preset: ToolPreset;
  readonly prompt: PromptBundle;
  readonly tools: readonly ToolSchema[];
  readonly maxTokens: number;
  readonly seed?: number;
}

export interface LLMTokenUsage {
  readonly promptTokens: number;
  readonly cachedPromptTokens: number;
  readonly completionTokens: number;
}

export interface LLMCompletionResponse {
  readonly thought: string;
  readonly toolCalls: readonly ToolCallRequest[];
  readonly usage: LLMTokenUsage;
  readonly repairedMalformedJson: boolean;
  readonly modelId: string;
}

export interface LLMProviderPort {
  readonly modelId: string;
  complete(request: LLMCompletionRequest): Promise<LLMCompletionResponse>;
}
