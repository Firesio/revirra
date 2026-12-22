import { APICallError } from "ai";
import { MockLanguageModelV4 } from "ai/test";
import { expect, test } from "vitest";
import { runEvalToolsProbe } from "../src/eval-tools.ts";
import { scripted } from "./mock-model.ts";

function refusing(statusCode: number, responseBody: string): MockLanguageModelV4 {
  return new MockLanguageModelV4({
    doGenerate: () => Promise.reject(new APICallError({ message: "refused", url: "http://localhost", requestBodyValues: {}, statusCode, responseBody })),
  });
}

test("eval:tools passes on valid structured tool call and enforces max_tokens ceiling", async () => {
  const model = scripted({ text: "Checking terrain.", calls: [{ name: "survey", input: '{"radius":1}' }], finish: "tool-calls", outputTokens: 42 });
  const report = await runEvalToolsProbe({ model, modelId: "granite4", maxTokensCap: 4096 });

  expect(report.ok).toBe(true);
  expect(report.status).toBe("PASS");
  expect(report.maxTokensSent).toBe(1024);
  expect(model.doGenerateCalls[0]?.maxOutputTokens).toBe(1024);
});

test("eval:tools flags HTTP 410 deprecated models", async () => {
  const report = await runEvalToolsProbe({ model: refusing(410, '{"error":"Model deprecated"}'), modelId: "retired-model" });
  expect(report.ok).toBe(false);
  expect(report.status).toBe("DEPRECATED_MODEL");
  expect(report.httpStatus).toBe(410);
});

test("eval:tools flags capacity / RPM saturation", async () => {
  const report = await runEvalToolsProbe({ model: refusing(429, "Capacity temporarily exceeded"), modelId: "deepseek-v4.1" });
  expect(report.ok).toBe(false);
  expect(report.status).toBe("CAPACITY_EXCEEDED");
});

test("eval:tools flags runaway thinking-token exhaustion with zero tool calls", async () => {
  const model = scripted({ reasoning: "thinking endlessly...", finish: "length", outputTokens: 512 });
  const report = await runEvalToolsProbe({ model, modelId: "qwen3.8", maxTokensCap: 512 });
  expect(report.ok).toBe(false);
  expect(report.status).toBe("THINKING_TOKEN_RUNAWAY");
});

test("eval:tools flags mistralai response_format stripping warning", async () => {
  const model = scripted({ text: "Plain text without tool call", outputTokens: 20 });
  const report = await runEvalToolsProbe({ model, modelId: "mistralai/mistral-small-3.1" });
  expect(report.ok).toBe(false);
  expect(report.status).toBe("RESPONSE_FORMAT_STRIPPED");
  expect(report.warnings.length).toBeGreaterThan(0);
});
