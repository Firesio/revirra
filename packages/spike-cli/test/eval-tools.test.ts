import { expect, test } from "vitest";
import { runEvalToolsProbe } from "../src/eval-tools.ts";
import type { FetchLike } from "../src/providers/openai-compat.ts";

function fakeFetch(status: number, payload: unknown): FetchLike {
  return async () => ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => payload,
    text: async () => (typeof payload === "string" ? payload : JSON.stringify(payload)),
  });
}

test("eval:tools passes on valid structured tool call and enforces max_tokens ceiling + collectLog=false", async () => {
  let capturedBody = "";
  let capturedCollectLog = "";
  const fetchSpy: FetchLike = async (_url, init) => {
    capturedBody = init.body;
    capturedCollectLog = init.headers["cf-aig-collect-log"] ?? "";
    return {
      ok: true,
      status: 200,
      json: async () => ({
        choices: [
          {
            finish_reason: "tool_calls",
            message: {
              content: "Checking terrain.",
              tool_calls: [{ id: "tc_1", function: { name: "survey", arguments: "{\"radius\":1}" } }],
            },
          },
        ],
        usage: { completion_tokens: 42 },
      }),
      text: async () => "",
    };
  };

  const report = await runEvalToolsProbe({
    baseUrl: "https://gateway.ai.cloudflare.com/v1/acct/revirra/workers-ai/v1",
    modelId: "@cf/ibm-granite/granite-4.0-h-micro",
    maxTokensCap: 4096,
    fetchImpl: fetchSpy,
  });

  expect(report.ok).toBe(true);
  expect(report.status).toBe("PASS");
  expect(report.maxTokensSent).toBe(1024);
  expect(capturedCollectLog).toBe("false");
  expect(capturedBody).toContain("\"max_tokens\":1024");
});

test("eval:tools flags HTTP 410 / 5028 deprecated models", async () => {
  const report = await runEvalToolsProbe({
    baseUrl: "http://localhost:11434/v1",
    modelId: "@cf/legacy/retired-model",
    fetchImpl: fakeFetch(410, "{\"errors\":[{\"code\":5028,\"message\":\"Model deprecated\"}]}"),
  });
  expect(report.ok).toBe(false);
  expect(report.status).toBe("DEPRECATED_MODEL");
  expect(report.httpStatus).toBe(410);
});

test("eval:tools flags Workers AI 3040 capacity / RPM saturation", async () => {
  const report = await runEvalToolsProbe({
    baseUrl: "http://localhost:11434/v1",
    modelId: "@cf/deepseek-ai/deepseek-v4.1-flash-1017",
    fetchImpl: fakeFetch(429, "3040 Capacity temporarily exceeded"),
  });
  expect(report.ok).toBe(false);
  expect(report.status).toBe("CAPACITY_EXCEEDED");
});

test("eval:tools flags runaway thinking-token exhaustion with zero tool calls", async () => {
  const report = await runEvalToolsProbe({
    baseUrl: "http://localhost:11434/v1",
    modelId: "@cf/qwen/qwen3.8-27b",
    maxTokensCap: 512,
    fetchImpl: fakeFetch(200, {
      choices: [
        {
          finish_reason: "length",
          message: { content: "", reasoning_content: "thinking endlessly..." },
        },
      ],
      usage: { completion_tokens: 512 },
    }),
  });
  expect(report.ok).toBe(false);
  expect(report.status).toBe("THINKING_TOKEN_RUNAWAY");
});

test("eval:tools flags mistralai response_format stripping warning", async () => {
  const report = await runEvalToolsProbe({
    baseUrl: "http://localhost:11434/v1",
    modelId: "@cf/mistralai/mistral-small-3.1",
    fetchImpl: fakeFetch(200, {
      choices: [{ finish_reason: "stop", message: { content: "Plain text without tool call" } }],
      usage: { completion_tokens: 20 },
    }),
  });
  expect(report.ok).toBe(false);
  expect(report.status).toBe("RESPONSE_FORMAT_STRIPPED");
  expect(report.warnings.length).toBeGreaterThan(0);
});
