/**
 * What a model reads: the server's connection briefing as the unchanging prefix, then the
 * chassis' standing orders and a complete telemetry reading from the live projector.
 */

import type { ToolSchema } from "./providers/types.ts";
import { MCP_INITIALIZE_INSTRUCTIONS } from "./game.ts";

export interface PromptBundle {
  readonly staticPrefix: string;
  readonly semiStaticOrders: string;
  readonly dynamicTail: string;
  readonly estimatedStaticTokens: number;
  readonly estimatedDynamicTokens: number;
}

/** Thought is read from what the model writes before it calls; there is no tool for it. */
const DIAGNOSTIC_RULE =
  "DIAGNOSTIC_BUS: Always write a concise 1-2 sentence diagnostic log in plain text before calling hardware commands. It stays on the LEO buffer; only transmit radiates over surface RF. This link wakes you when there is something to do: do not wait or list chassis.";

export function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

export function buildStaticPrefix(tools: readonly ToolSchema[]): string {
  return [MCP_INITIALIZE_INSTRUCTIONS, `COMMANDS ON THIS LINK: ${tools.map((t) => t.name).join(", ")}.`, DIAGNOSTIC_RULE].join("\n\n");
}

export interface PromptParts {
  readonly tools: readonly ToolSchema[];
  /** `ASSET` line and standing orders of the chassis. */
  readonly orders: string;
  readonly wakeTrigger: string;
  /** Replies to the last commands. */
  readonly lastReplies: readonly string[];
  /** Telemetry and fenced radio, as an MCP reply would carry them. */
  readonly telemetry: string;
}

export function assemblePromptBundle(parts: PromptParts): PromptBundle {
  const staticPrefix = buildStaticPrefix(parts.tools);
  const replies = parts.lastReplies.length > 0 ? `LAST_COMMANDS:\n${parts.lastReplies.join("\n")}` : "";
  const dynamicTail = [`WAKE: ${parts.wakeTrigger}`, replies, parts.telemetry].filter((s) => s.length > 0).join("\n\n");
  return {
    staticPrefix,
    semiStaticOrders: parts.orders,
    dynamicTail,
    estimatedStaticTokens: estimateTokens(staticPrefix),
    estimatedDynamicTokens: estimateTokens(parts.orders) + estimateTokens(dynamicTail),
  };
}
