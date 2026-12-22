/**
 * The one way the server reaches a language model, ready and unused (decisions D-32): nothing
 * imports it yet. How to add a feature: docs/engineering/architecture.md §3.
 */

import type { LanguageModel } from "ai";

/** Every feature allowed to call a model. None yet, so no call to `withModel` type-checks. */
export const AI_FEATURES = [] as const;

export type AiFeature = (typeof AI_FEATURES)[number];

export type AiEnv = Pick<Env, "AI_ENABLED" | "AI_LIMITER"> & { readonly AI?: Ai };

export type AiRefusal = "disabled" | "unknown_feature" | "no_binding" | "limited";

export type AiResult<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly reason: AiRefusal | "gateway_failed" };

/** The libraries behind a model, loaded only for a call the gate let through. */
type LoadProvider = () => Promise<typeof import("./provider.ts")>;

async function refusal(env: AiEnv, features: readonly string[], feature: string): Promise<AiRefusal | Ai> {
  if (env.AI_ENABLED !== "true") return "disabled";
  if (!features.includes(feature)) return "unknown_feature";
  if (!env.AI) return "no_binding";
  const { success } = await env.AI_LIMITER.limit({ key: feature });
  return success ? env.AI : "limited";
}

/** Tests pass their own features and loader; production code uses `withModel`. */
export function createAiAccess<const F extends string>(
  features: readonly F[],
  load: LoadProvider = () => import("./provider.ts"),
) {
  /** Gives `use` a model for `feature`. One run counts once against the feature's limit. */
  return async <T>(env: AiEnv, feature: F, use: (model: LanguageModel) => Promise<T>): Promise<AiResult<T>> => {
    const gate = await refusal(env, features, feature);
    if (typeof gate === "string") return { ok: false, reason: gate };
    const provider = await load();
    try {
      return { ok: true, value: await use(provider.languageModel(gate, feature)) };
    } catch (error) {
      if (provider.isGatewayFailure(error)) return { ok: false, reason: "gateway_failed" };
      throw error;
    }
  };
}

export const withModel = createAiAccess(AI_FEATURES);
