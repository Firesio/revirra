import type { PromptBundle, ToolCallRequest, ToolPreset, ToolSchema } from "../types.ts";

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
  readonly rawContent: string;
  readonly usage: LLMTokenUsage;
  readonly repairedMalformedJson: boolean;
  readonly modelId: string;
}

export interface LLMProviderPort {
  readonly modelId: string;
  complete(request: LLMCompletionRequest): Promise<LLMCompletionResponse>;
}
