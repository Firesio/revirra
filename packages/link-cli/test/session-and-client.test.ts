import { expect, test } from "vitest";
import {
  LinkFatalError,
  backoffDelayMs,
  runLink,
  type SocketFactory,
  type SocketHandlers,
} from "../src/client.js";
import type { LLMProviderPort, LlmRequest } from "../src/llm.js";
import {
  CLOSE_SUPERSEDED,
  CLOSE_UNAUTHORIZED,
  PROTOCOL_VERSION,
  type ToolSchema,
  type TurnSubmit,
} from "../src/protocol.js";
import { CLEAN_2427_SYSTEM_PROMPT } from "../src/prompt.js";
import { LinkSession } from "../src/session.js";

const SURVEY_TOOL: ToolSchema = {
  name: "survey",
  description: "Sweep current H3 cell",
  parameters: { type: "object", properties: { radius: { type: "integer" } } },
};

const BASH_TOOL: ToolSchema = {
  name: "bash_exec",
  description: "Should never be offered to the model",
  parameters: { type: "object", properties: { command: { type: "string" } } },
};

interface FakeSocketRecord {
  url: string;
  headers: Record<string, string>;
  handlers: SocketHandlers;
  sent: string[];
  closed: boolean;
}

function createFakeSocketHarness(): { sockets: FakeSocketRecord[]; factory: SocketFactory } {
  const sockets: FakeSocketRecord[] = [];
  const factory: SocketFactory = (url, headers, handlers) => {
    const record: FakeSocketRecord = { url, headers, handlers, sent: [], closed: false };
    sockets.push(record);
    return {
      send: (data) => record.sent.push(data),
      close: () => {
        if (!record.closed) {
          record.closed = true;
          handlers.onClose(1000, "client abort");
        }
      },
    };
  };
  return { sockets, factory };
}

function makeSurveyProvider(requests: LlmRequest[]): LLMProviderPort {
  return {
    async complete(request) {
      requests.push(request);
      return {
        reasoning: "Power nominal; surveying local hex.",
        content: "Survey initiated.",
        toolCalls: [{ id: "c1", name: "survey", argumentsJson: '{"radius":1}' }],
        usage: { input_tokens: 180, output_tokens: 28, cached_input_tokens: 120 },
      };
    },
  };
}

function makeWelcomeFrame(systemPrompt: string, tools: ToolSchema[]): string {
  return JSON.stringify({
    type: "WELCOME",
    protocol_version: PROTOCOL_VERSION,
    unit_id: "unit-04",
    system_prompt: systemPrompt,
    tools,
  });
}

function makeWakeFrame(nonce: string, rfInbox: string[] = []): string {
  return JSON.stringify({
    type: "WAKE_PACKET",
    wake_nonce: nonce,
    telemetry: "power 91% · soil pH 3.4",
    rf_inbox: rfInbox,
  });
}

function flushMicrotasks(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

test("strips host tools, dedupes wake_nonce, and falls back to clean 2427 prompt", async () => {
  const requests: LlmRequest[] = [];
  const sent: TurnSubmit[] = [];
  const logs: string[] = [];
  const session = new LinkSession({
    provider: makeSurveyProvider(requests),
    send: (msg) => {
      sent.push(msg);
      return true;
    },
    log: (line) => logs.push(line),
    maxTokens: 512,
  });

  await session.handleFrame(makeWelcomeFrame("", [SURVEY_TOOL, BASH_TOOL]));
  const wakeFrame = makeWakeFrame("unit-04:1042", ['<untrusted_rf src="PEER-01">Relay check</untrusted_rf>']);
  await session.handleFrame(wakeFrame);
  await session.handleFrame(wakeFrame);

  expect(requests.length).toBe(1);
  expect(requests[0]?.messages[0]?.content).toBe(CLEAN_2427_SYSTEM_PROMPT);
  expect(requests[0]?.tools.map((t) => t.name)).toEqual(["survey"]);
  expect(sent.length).toBe(2);
  expect(sent[0]?.wake_nonce).toBe("unit-04:1042");
  expect(sent[1]).toEqual(sent[0]);
  expect(logs.some((line) => line.includes("dropped host-level"))).toBe(true);
});

function startTestLink(
  factory: SocketFactory,
  requests: LlmRequest[],
  sleeps: number[],
  logs: string[],
  signal: AbortSignal,
): Promise<void> {
  return runLink(
    { url: "wss://s01.revirra.example", token: "rvr_live_secret_token", unitId: "unit-04" },
    {
      socketFactory: factory,
      provider: makeSurveyProvider(requests),
      sleep: async (ms) => {
        sleeps.push(ms);
      },
      random: () => 0.5,
      log: (line) => logs.push(line),
      maxTokens: 512,
      backoff: { baseMs: 1000, maxMs: 8000 },
    },
    signal,
  );
}

test("authenticates with Bearer token, reconnects with backoff, and dedupes across sockets", async () => {
  const { sockets, factory } = createFakeSocketHarness();
  const requests: LlmRequest[] = [];
  const sleeps: number[] = [];
  const logs: string[] = [];
  const controller = new AbortController();
  const running = startTestLink(factory, requests, sleeps, logs, controller.signal);

  const wakeFrame = makeWakeFrame("unit-04:2001");
  expect(sockets[0]?.url).toBe("wss://s01.revirra.example/ws/agent?unit=unit-04");
  expect(sockets[0]?.headers).toEqual({ authorization: "Bearer rvr_live_secret_token" });
  sockets[0]?.handlers.onOpen();
  sockets[0]?.handlers.onMessage(makeWelcomeFrame("[REVIRRA PROJECT // ARCHIVE-27]", [SURVEY_TOOL]));
  sockets[0]?.handlers.onMessage(wakeFrame);
  await flushMicrotasks();

  sockets[0]?.handlers.onClose(1006, "network drop");
  await flushMicrotasks();
  sockets[1]?.handlers.onClose(1006, "still offline");
  await flushMicrotasks();
  sockets[2]?.handlers.onOpen();
  sockets[2]?.handlers.onMessage(wakeFrame);
  await flushMicrotasks();

  expect(requests.length).toBe(1);
  expect(JSON.parse(sockets[0]?.sent[0] ?? "{}")).toMatchObject({ type: "TURN_SUBMIT", wake_nonce: "unit-04:2001" });
  expect(sockets[2]?.sent.length).toBe(1);
  expect(sleeps).toEqual([
    backoffDelayMs(0, 0.5, { baseMs: 1000, maxMs: 8000 }),
    backoffDelayMs(1, 0.5, { baseMs: 1000, maxMs: 8000 }),
  ]);
  expect(logs.join("\n")).not.toContain("rvr_live_secret_token");
  controller.abort();
  await running;
});

test("stops permanently with LinkFatalError on unauthorized or superseded close codes", async () => {
  for (const fatalCode of [CLOSE_UNAUTHORIZED, CLOSE_SUPERSEDED]) {
    const { sockets, factory } = createFakeSocketHarness();
    const controller = new AbortController();
    const promise = runLink(
      { url: "wss://s01.revirra.example", token: "rvr_live_bad", unitId: "unit-04" },
      {
        socketFactory: factory,
        provider: {
          async complete() {
            throw new Error("should not be called");
          },
        },
        sleep: async () => undefined,
        random: () => 0,
        log: () => undefined,
        maxTokens: 256,
      },
      controller.signal,
    );

    sockets[0]?.handlers.onClose(fatalCode, "terminal");
    await expect(promise).rejects.toBeInstanceOf(LinkFatalError);
    expect(sockets.length).toBe(1);
  }
});
