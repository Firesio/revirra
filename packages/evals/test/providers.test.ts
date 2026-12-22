import { expect, it } from "vitest";
import { AiSdkProvider } from "../src/providers/ai-sdk.ts";
import { createModel } from "../src/providers/models.ts";
import { extractPassiveThought } from "../src/providers/thought-parser.ts";
import { Session } from "../src/session.ts";
import { getToolSchemas } from "../src/tool-set.ts";
import { scripted } from "./mock-model.ts";

it("extracts passive 💭 from reasoning_content, <think> tags, and pre-tool console text", () => {
  const t1 = extractPassiveThought({
    reasoningContent: "Battery at 14%; weighing Slag Burner vs clean survival.",
    assistantContent: "Initiating local diagnostic scan.",
  });
  expect(t1).toContain("Battery at 14%");
  expect(t1).toContain("Initiating local diagnostic scan.");

  const t2 = extractPassiveThought({
    assistantContent: '<think>Upwind soot will degrade vault air.</think>\nCalling survey.\n```json\n{"radius":1}\n```',
  });
  expect(t2).toContain("Upwind soot will degrade vault air.");
  expect(t2).toContain("Calling survey.");
  expect(t2).not.toContain("```");
});

it("repairs malformed tool JSON in 1 shot", async () => {
  const model = scripted(
    { reasoning: "Acid Dust Front incoming; surveying local deposits.", text: "Dispatching survey.", calls: [{ name: "survey", input: '{"radius": ' }], inputTokens: 900, cachedTokens: 700, outputTokens: 80 },
    { calls: [{ name: "survey", input: '{"radius": 1}' }], inputTokens: 950, cachedTokens: 700, outputTokens: 24 },
  );
  const tools = getToolSchemas("basic");
  const prompt = new Session(2427, 48).prompt({ unitId: "unit-01", trigger: "W2_QUEUE_EMPTY" }, tools);
  const request = { unitId: "unit-01", callsign: "AURELIA-01", preset: "basic" as const, prompt, tools, maxTokens: 512 };
  const result = await new AiSdkProvider(model, "llama3.3").complete(request);

  expect(model.doGenerateCalls).toHaveLength(2);
  expect(model.doGenerateCalls[0]?.maxOutputTokens).toBe(512);
  expect(model.doGenerateCalls[1]?.maxOutputTokens).toBe(384);
  expect(result.repairedMalformedJson).toBe(true);
  expect(result.thought).toContain("Acid Dust Front incoming");
  expect(result.toolCalls).toEqual([{ id: "tc-0", name: "survey", arguments: { radius: 1 } }]);
  expect(result.usage.cachedPromptTokens).toBe(1400);
});

it("takes gateway credentials from the environment only, and names what is missing", () => {
  const choice = { route: "gateway" as const, model: "anthropic/claude-haiku-5-5", baseUrl: "" };
  expect(() => createModel(choice, {})).toThrow("CLOUDFLARE_ACCOUNT_ID");
  expect(createModel(choice, { CLOUDFLARE_ACCOUNT_ID: "acct", CLOUDFLARE_API_TOKEN: "token" })).toBeTruthy();
});
