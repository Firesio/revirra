/** The AI SDK's mock model, answering from a script: no network in any test. */

import { MockLanguageModelV4 } from "ai/test";

type Generate = Awaited<ReturnType<MockLanguageModelV4["doGenerate"]>>;

export interface Scripted {
  readonly text?: string;
  readonly reasoning?: string;
  readonly calls?: readonly { readonly name: string; readonly input: string }[];
  readonly finish?: "stop" | "length" | "tool-calls";
  readonly inputTokens?: number;
  readonly cachedTokens?: number;
  readonly outputTokens?: number;
}

export function answer(s: Scripted): Generate {
  const content: Generate["content"] = [];
  if (s.reasoning) content.push({ type: "reasoning", text: s.reasoning });
  if (s.text) content.push({ type: "text", text: s.text });
  for (const [i, call] of (s.calls ?? []).entries()) {
    content.push({ type: "tool-call", toolCallId: `tc-${String(i)}`, toolName: call.name, input: call.input });
  }
  const finish = s.finish ?? "stop";
  return {
    content,
    finishReason: { unified: finish, raw: finish },
    usage: {
      inputTokens: { total: s.inputTokens ?? 100, noCache: undefined, cacheRead: s.cachedTokens ?? 0, cacheWrite: undefined },
      outputTokens: { total: s.outputTokens ?? 10, text: undefined, reasoning: undefined },
    },
    warnings: [],
  };
}

/** Answers in order; `model.doGenerateCalls` keeps what was asked. */
export function scripted(...answers: readonly Scripted[]): MockLanguageModelV4 {
  return new MockLanguageModelV4({ doGenerate: answers.map(answer) });
}
