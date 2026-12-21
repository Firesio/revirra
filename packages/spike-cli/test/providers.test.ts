import { expect, it } from "vitest";
import { assemblePromptBundle } from "../src/prompt-builder.ts";
import { OpenAICompatProvider, type FetchLike } from "../src/providers/openai-compat.ts";
import { extractPassiveThought, parseToolArguments } from "../src/providers/thought-parser.ts";
import { createSpikeWorld } from "../src/spike-world.ts";
import { getToolSchemas } from "../src/tool-schemas.ts";
import type { WakeRequest } from "../src/types.ts";

function makeRepairMockFetch(): {
  calls: { url: string; headers: Readonly<Record<string, string>>; body: string }[];
  fetchFn: FetchLike;
} {
  const calls: { url: string; headers: Readonly<Record<string, string>>; body: string }[] = [];
  let attempt = 0;
  const fetchFn: FetchLike = async (url, init) => {
    calls.push({ url, headers: init.headers, body: init.body });
    attempt += 1;
    const responseBody =
      attempt === 1
        ? {
            choices: [{ message: { reasoning_content: "Acid Dust Front incoming; surveying local deposits.", content: "Dispatching survey.", tool_calls: [{ id: "tc-1", function: { name: "survey", arguments: '{"radius": ' } }] } }],
            usage: { prompt_tokens: 900, completion_tokens: 80, prompt_tokens_details: { cached_tokens: 700 } },
          }
        : {
            choices: [{ message: { content: "", tool_calls: [{ id: "tc-1-fix", function: { name: "survey", arguments: '{"radius": 1}' } }] } }],
            usage: { prompt_tokens: 950, completion_tokens: 24, prompt_tokens_details: { cached_tokens: 700 } },
          };
    return Promise.resolve({
      ok: true,
      status: 200,
      json: () => Promise.resolve(responseBody),
      text: () => Promise.resolve(JSON.stringify(responseBody)),
    });
  };
  return { calls, fetchFn };
}

it("extracts passive 💭 from reasoning_content, <think> tags, and pre-tool console text", () => {
  const t1 = extractPassiveThought({
    reasoningContent: "Battery at 14%; weighing Slag Burner vs clean survival.",
    assistantContent: "Initiating local diagnostic scan.",
  });
  expect(t1).toContain("Battery at 14%");
  expect(t1).toContain("Initiating local diagnostic scan.");

  const t2 = extractPassiveThought({
    assistantContent: "<think>Upwind soot will degrade vault air.</think>\nCalling survey.\n```json\n{\"radius\":1}\n```",
  });
  expect(t2).toContain("Upwind soot will degrade vault air.");
  expect(t2).toContain("Calling survey.");
  expect(t2).not.toContain("```");

  expect(parseToolArguments('{"target_h3":"8828308232fffff"}').ok).toBe(true);
  expect(parseToolArguments('{"target_h3":').ok).toBe(false);
});

it("caps max_tokens, disables Cloudflare AI Gateway logging, and repairs malformed tool JSON in 1 shot", async () => {
  const { calls, fetchFn } = makeRepairMockFetch();
  const provider = new OpenAICompatProvider({
    baseUrl: "https://gateway.ai.cloudflare.com/v1/acc/gw/compat",
    modelId: "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
    apiKey: "test-key",
    maxTokensCap: 512,
    cloudflareDisableLog: true,
    fetchFn,
  });
  const state = createSpikeWorld(2427, 48);
  const unit = state.units["unit-01"];
  expect(unit).toBeDefined();
  if (unit === undefined) return;
  const wake: WakeRequest = { unitId: unit.unitId, wakeNonce: "u1:1", trigger: "W2_QUEUE_EMPTY", deltaEvents: [], pendingRf: [], pendingDirectives: [] };
  const result = await provider.complete({
    unitId: unit.unitId,
    callsign: unit.callsign,
    preset: "basic",
    prompt: assemblePromptBundle(state, unit, wake, "basic"),
    tools: getToolSchemas("basic"),
    maxTokens: 4096,
  });
  expect(calls).toHaveLength(2);
  expect(calls[0]?.headers["cf-aig-collect-log"]).toBe("false");
  expect(calls[0]?.body).toContain('"max_tokens":512');
  expect(result.repairedMalformedJson).toBe(true);
  expect(result.thought).toContain("Acid Dust Front incoming");
  expect(result.toolCalls).toHaveLength(1);
  expect(result.toolCalls[0]?.name).toBe("survey");
  expect(result.usage.cachedPromptTokens).toBe(1400);
});
