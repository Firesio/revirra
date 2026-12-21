import { isRecord, parseJsonUnknown } from "../guards.js";

const THINK_TAG_REGEX = /<think>([\s\S]*?)<\/think>/gi;
const JSON_FENCE_REGEX = /```(?:json)?[\s\S]*?```/gi;

export interface PassiveThoughtInput {
  readonly reasoningContent?: string;
  readonly assistantContent?: string;
}

function extractThinkTags(text: string): { thoughts: string[]; remainder: string } {
  const thoughts: string[] = [];
  const remainder = text.replace(THINK_TAG_REGEX, (_match, inner: string) => {
    const trimmed = inner.trim();
    if (trimmed.length > 0) {
      thoughts.push(trimmed);
    }
    return "";
  });
  return { thoughts, remainder };
}

function cleanPreToolText(text: string): string {
  return text
    .replace(JSON_FENCE_REGEX, "")
    .replace(/<\/?think>/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function extractPassiveThought(input: PassiveThoughtInput): string {
  const fragments: string[] = [];
  const nativeReasoning = (input.reasoningContent ?? "").trim();
  if (nativeReasoning.length > 0) {
    fragments.push(nativeReasoning.replace(/\s+/g, " "));
  }
  const content = input.assistantContent ?? "";
  if (content.trim().length > 0) {
    const { thoughts, remainder } = extractThinkTags(content);
    for (const block of thoughts) {
      const normalized = block.replace(/\s+/g, " ");
      if (!fragments.includes(normalized)) {
        fragments.push(normalized);
      }
    }
    const plain = cleanPreToolText(remainder);
    if (plain.length > 0 && !fragments.includes(plain)) {
      fragments.push(plain);
    }
  }
  return fragments.join(" | ").trim();
}

export type ParsedToolArgs =
  | { readonly ok: true; readonly args: Record<string, unknown> }
  | { readonly ok: false; readonly raw: string };

export function parseToolArguments(rawArgs: unknown): ParsedToolArgs {
  if (isRecord(rawArgs)) {
    return { ok: true, args: rawArgs };
  }
  if (typeof rawArgs !== "string") {
    return { ok: false, raw: String(rawArgs) };
  }
  const trimmed = rawArgs.trim();
  if (trimmed.length === 0) {
    return { ok: true, args: {} };
  }
  const parsed = parseJsonUnknown(trimmed);
  if (parsed.ok && isRecord(parsed.value)) {
    return { ok: true, args: parsed.value };
  }
  return { ok: false, raw: trimmed };
}
