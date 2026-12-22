/**
 * The two ways to a model: Cloudflare AI Gateway, or any OpenAI-compatible server such as a
 * local Ollama. Keys are read from the environment only and are never logged or written out.
 */

import { createOpenAICompatible } from "@ai-sdk/openai-compatible";
import { createAI, type CloudflareLanguageModelId } from "agents/models/ai-sdk";
import type { LanguageModel } from "ai";

export type ModelRoute = "gateway" | "openai-compatible";

export interface ModelChoice {
  readonly route: ModelRoute;
  readonly model: string;
  readonly baseUrl: string;
  readonly gatewayId?: string | undefined;
}

export type Environment = Readonly<Record<string, string | undefined>>;

function required(env: Environment, name: string): string {
  const value = env[name];
  if (!value) throw new Error(`${name} must be set in the environment to use the AI Gateway`);
  return value;
}

/** `@cf/…`, `<author>/<model>` or `dynamic/<route>`. */
const isGatewayModel = (id: string): id is CloudflareLanguageModelId => id.includes("/");

function gatewayModel(choice: ModelChoice, env: Environment): LanguageModel {
  const account = { accountId: required(env, "CLOUDFLARE_ACCOUNT_ID"), apiToken: required(env, "CLOUDFLARE_API_TOKEN") };
  if (!isGatewayModel(choice.model)) throw new Error(`${choice.model} is no gateway model id: name it @cf/… or author/model`);
  return createAI({ ...account, ...(choice.gatewayId ? { id: choice.gatewayId } : {}) })(choice.model);
}

export function createModel(choice: ModelChoice, env: Environment): LanguageModel {
  if (choice.route === "gateway") return gatewayModel(choice, env);
  const apiKey = env["REVIRRA_LLM_API_KEY"];
  return createOpenAICompatible({ name: "openai-compatible", baseURL: choice.baseUrl, includeUsage: true, ...(apiKey ? { apiKey } : {}) })(choice.model);
}
