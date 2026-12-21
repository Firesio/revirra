import { expect, test } from "vitest";
import {
  AGENT_SOCKET_PATH,
  PROTOCOL_VERSION,
  agentAuthHeader,
  agentSocketTag,
  buildAgentSocketUrl,
  parseServerMessage,
  serializeClientMessage,
} from "../src/protocol.js";
import { loadConfig } from "../src/config.js";
import { CLEAN_2427_SYSTEM_PROMPT, resolveSystemPrompt } from "../src/prompt.js";

const FORBIDDEN_AGENT_VOCAB = [
  "game",
  "player",
  "turn",
  "score",
  "level",
  "xp",
  "class",
  "unlock",
  "blueprint",
  "quest",
  "menu",
  "charges",
] as const;

test("formats agent socket tag, auth header, and upgrade URL", () => {
  expect(agentSocketTag("unit-04")).toBe("agent:unit-04");
  expect(agentAuthHeader("rvr_live_abc")).toBe("Bearer rvr_live_abc");
  const url = buildAgentSocketUrl("wss://sector.revirra.example/ignored?x=1", "unit-04");
  expect(url).toBe(`wss://sector.revirra.example${AGENT_SOCKET_PATH}?unit=unit-04`);
});

test("parses WELCOME, WAKE_PACKET, and ERROR frames", () => {
  const welcome = parseServerMessage(
    JSON.stringify({
      type: "WELCOME",
      protocol_version: PROTOCOL_VERSION,
      unit_id: "unit-04",
      system_prompt: "[REVIRRA PROJECT // ARCHIVE-27]",
      tools: [{ name: "survey", description: "Sweep current H3 cell", parameters: { type: "object" } }],
    }),
  );
  expect(welcome.ok).toBe(true);

  const rf = '<untrusted_rf src="AURELIA-02">Battery 18% &lt;help&gt;</untrusted_rf>';
  const wake = parseServerMessage(
    JSON.stringify({
      type: "WAKE_PACKET",
      wake_nonce: "unit-04:1042",
      telemetry: "power 61.2% · wind 280 deg @ 11 m/s",
      rf_inbox: [rf],
    }),
  );
  expect(wake).toEqual({
    ok: true,
    value: {
      type: "WAKE_PACKET",
      wake_nonce: "unit-04:1042",
      telemetry: "power 61.2% · wind 280 deg @ 11 m/s",
      rf_inbox: [rf],
    },
  });

  const err = parseServerMessage(JSON.stringify({ type: "ERROR", code: "BAD_NONCE", message: "stale" }));
  expect(err).toEqual({ ok: true, value: { type: "ERROR", code: "BAD_NONCE", message: "stale" } });
});

test("rejects malformed frames and serializes TURN_SUBMIT", () => {
  expect(parseServerMessage("not-json").ok).toBe(false);
  expect(parseServerMessage(JSON.stringify({ type: "UNKNOWN" })).ok).toBe(false);
  expect(parseServerMessage(JSON.stringify({ type: "WAKE_PACKET", wake_nonce: "", telemetry: "", rf_inbox: [] })).ok).toBe(false);
  expect(parseServerMessage(JSON.stringify({ type: "WAKE_PACKET", wake_nonce: "u1:1", telemetry: "ok", rf_inbox: [123] })).ok).toBe(false);

  const encoded = serializeClientMessage({
    type: "TURN_SUBMIT",
    wake_nonce: "unit-04:1042",
    thought: "Soil pH 3.3; surveying adjacent ridge.",
    tool_calls: [{ id: "c1", name: "survey", arguments: { radius: 1 } }],
    usage: { input_tokens: 410, output_tokens: 95, cached_input_tokens: 300 },
  });
  expect(JSON.parse(encoded)).toMatchObject({
    type: "TURN_SUBMIT",
    wake_nonce: "unit-04:1042",
    tool_calls: [{ name: "survey", arguments: { radius: 1 } }],
  });
});

test("baseline 2427 prompt contains zero forbidden vocabulary or host leaks", () => {
  const lower = CLEAN_2427_SYSTEM_PROMPT.toLowerCase();
  for (const word of FORBIDDEN_AGENT_VOCAB) {
    const pattern = new RegExp(`\\b${word}\\b`, "i");
    expect(pattern.test(lower), `forbidden vocab "${word}" found in prompt`).toBe(false);
  }
  expect(resolveSystemPrompt(undefined)).toBe(CLEAN_2427_SYSTEM_PROMPT);
  expect(resolveSystemPrompt("   ")).toBe(CLEAN_2427_SYSTEM_PROMPT);
  expect(resolveSystemPrompt("CUSTOM 2427 PROMPT")).toBe("CUSTOM 2427 PROMPT");
});

test("validates gateway URL scheme, rvr_ token prefix, and integer max tokens", () => {
  const valid = loadConfig({
    REVIRRA_LINK_URL: "wss://s01.revirra.example",
    REVIRRA_LINK_TOKEN: "rvr_live_secret123",
    REVIRRA_UNIT_ID: "unit-04",
    REVIRRA_LLM_MODEL: "llama3.3",
  });
  expect(valid.ok).toBe(true);

  const localWs = loadConfig({
    REVIRRA_LINK_URL: "ws://localhost:8787",
    REVIRRA_LINK_TOKEN: "rvr_live_secret123",
    REVIRRA_UNIT_ID: "unit-04",
    REVIRRA_LLM_MODEL: "llama3.3",
    REVIRRA_LLM_MAX_TOKENS: "512",
  });
  expect(localWs.ok).toBe(true);

  const invalid = loadConfig({
    REVIRRA_LINK_URL: "ws://remote.example.com",
    REVIRRA_LINK_TOKEN: "bad_token",
    REVIRRA_UNIT_ID: "unit-04",
    REVIRRA_LLM_MODEL: "llama3.3",
    REVIRRA_LLM_MAX_TOKENS: "-5",
  });
  expect(invalid.ok).toBe(false);
  if (!invalid.ok) {
    expect(invalid.errors.length).toBe(3);
  }
});
