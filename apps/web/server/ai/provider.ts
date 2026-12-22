/** Workers AI through Cloudflare AI Gateway. Heavy: reached only by the dynamic import in `index.ts`. */

import { createAI } from "agents/models/ai-sdk";
import { APICallError, RetryError, type LanguageModel } from "ai";

/** Auto Router picks the model; the header keeps the pick on Workers AI, so no other provider bills. */
const MODEL = "cloudflare/auto";
const ONLY_WORKERS_AI = { "cf-aig-allowed-providers": "workers-ai" };

export function languageModel(binding: Ai, feature: string): LanguageModel {
  const provider = createAI({
    binding,
    id: "default",
    // Prompts and answers never reach the gateway's log.
    collectLog: false,
    metadata: { app: "revirra", feature },
  });
  return provider(MODEL, { headers: ONLY_WORKERS_AI });
}

/** A call the gateway or the model behind it failed, as opposed to a bug in the feature. */
export function isGatewayFailure(error: unknown): boolean {
  return APICallError.isInstance(RetryError.isInstance(error) ? error.lastError : error);
}
