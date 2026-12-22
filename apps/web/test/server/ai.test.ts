/** The AI base: gate, lazy load, the call the gateway gets and typed failures. No network. */

import { generateText } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { describe, expect, test, vi } from "vitest";
import { AI_FEATURES, createAiAccess, type AiEnv } from "../../server/ai/index.ts";
import * as provider from "../../server/ai/provider.ts";

const FEATURE = "test.probe";

/** A stand-in for `env.AI`: only `run` is ever called. */
function fakeBinding(run: (...args: unknown[]) => unknown): Ai {
  const binding: Ai = Object.assign(Object.create(null), { run });
  return binding;
}

function aiEnv(overrides: Partial<AiEnv> = {}): AiEnv {
  return {
    AI_ENABLED: "true",
    AI: fakeBinding(vi.fn()),
    AI_LIMITER: { limit: async () => ({ success: true }) },
    ...overrides,
  };
}

const answer = () =>
  Response.json({
    choices: [{ index: 0, message: { role: "assistant", content: "pong" }, finish_reason: "stop" }],
  });

const ask = createAiAccess([FEATURE]);
const prompt = (model: Parameters<typeof generateText>[0]["model"]) =>
  generateText({ model, prompt: "ping", maxRetries: 0 }).then((result) => result.text);

describe("the gate", () => {
  test("has no feature in production", () => {
    expect(AI_FEATURES).toEqual([]);
  });

  test.each([
    ["disabled", aiEnv({ AI_ENABLED: "false" }), FEATURE],
    ["disabled", aiEnv({ AI_ENABLED: "TRUE" }), FEATURE],
    ["unknown_feature", aiEnv(), "test.other"],
    ["no_binding", { ...aiEnv(), AI: undefined }, FEATURE],
    ["limited", aiEnv({ AI_LIMITER: { limit: async () => ({ success: false }) } }), FEATURE],
  ] as const)("refuses with %s, loading and calling nothing", async (reason, env, feature) => {
    const load = vi.fn(async () => provider);
    const use = vi.fn(prompt);
    const access = createAiAccess<string>([FEATURE], load);
    expect(await access(env, feature, use)).toEqual({ ok: false, reason });
    expect(load).not.toHaveBeenCalled();
    expect(use).not.toHaveBeenCalled();
  });

  test("spends nothing of the limit while AI is off", async () => {
    const limit = vi.fn(async () => ({ success: true }));
    await ask(aiEnv({ AI_ENABLED: "false", AI_LIMITER: { limit } }), FEATURE, prompt);
    expect(limit).not.toHaveBeenCalled();
  });

  test("gives an allowed feature a model, limited by its name", async () => {
    const limit = vi.fn(async () => ({ success: true }));
    const model = new MockLanguageModelV4({ modelId: "mock" });
    const access = createAiAccess([FEATURE], async () => ({ ...provider, languageModel: () => model }));
    const result = await access(aiEnv({ AI_LIMITER: { limit } }), FEATURE, async (given) => given);
    expect(result).toEqual({ ok: true, value: model });
    expect(limit).toHaveBeenCalledWith({ key: FEATURE });
  });
});

describe("the gateway call", () => {
  test("asks Auto Router for Workers AI only, tagged and unlogged", async () => {
    const run = vi.fn(async () => answer());
    const result = await ask(aiEnv({ AI: fakeBinding(run) }), FEATURE, prompt);
    expect(result).toEqual({ ok: true, value: "pong" });
    expect(run).toHaveBeenCalledExactlyOnceWith(
      "cloudflare/auto",
      expect.anything(),
      expect.objectContaining({
        extraHeaders: expect.objectContaining({ "cf-aig-allowed-providers": "workers-ai" }),
        gateway: expect.objectContaining({
          id: "default",
          collectLog: false,
          metadata: { app: "revirra", feature: FEATURE },
        }),
      }),
    );
  });

  test.each([
    ["an error reply", async () => new Response("bad gateway", { status: 502 })],
    ["a thrown binding error", async () => Promise.reject(new Error("upstream down"))],
  ])("turns %s into a typed result", async (_name, reply) => {
    const env = aiEnv({ AI: fakeBinding(vi.fn(reply)) });
    expect(await ask(env, FEATURE, prompt)).toEqual({ ok: false, reason: "gateway_failed" });
  });

  test("turns a failure that outlived its retries into a typed result", async () => {
    const env = aiEnv({ AI: fakeBinding(vi.fn(async () => new Response("busy", { status: 503 }))) });
    const retried = await ask(env, FEATURE, async (model) => (await generateText({ model, prompt: "ping", maxRetries: 1 })).text);
    expect(retried).toEqual({ ok: false, reason: "gateway_failed" });
  });

  test("lets a bug in the feature throw", async () => {
    await expect(ask(aiEnv(), FEATURE, async () => Promise.reject(new TypeError("bug")))).rejects.toThrow("bug");
  });
});
