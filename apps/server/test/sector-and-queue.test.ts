import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { handleWakeQueueBatch } from "../src/runner/queue-consumer.ts";
import { SUBTICK_INTERVAL_MS } from "../src/sector/alarm-mux.ts";
import { defaultSectorKernel, type SectorUnitRecord } from "../src/sector/kernel-port.ts";
import { SectorDO } from "../src/sector/sector-do.ts";
import { readSocketAttachment } from "../src/sector/ws-hub.ts";
import { isRecord } from "../src/util.ts";
import { FakeDoState, FakeHibernatableWebSocket, createFakeEnv } from "./fakes.ts";

const MIGRATION_SQL = readFileSync(
  path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../migrations/0001_initial.sql"),
  "utf8",
);

function makeUnit(overrides?: Partial<SectorUnitRecord>): SectorUnitRecord {
  return {
    unit_id: "unit-04",
    callsign: "AURELIA-04",
    lifecycle: "ACTIVE",
    hosting_mode: "link",
    h3_index: "8828308281fffff",
    battery_pct: 92,
    hull_pct: 100,
    daily_turns_used: 0,
    daily_tokens_used: 0,
    daily_token_hold: 0,
    wake_nonce: null,
    wake_lock_until_ms: 0,
    has_active_tasks: false,
    payload_json: "{}",
    ...overrides,
  };
}

test("SectorDO persists ws.serializeAttachment, self-heals lost alarms, enters IDLE_SLEEP, and flushes R2 snapshots", async () => {
  let clock = 1_700_000_000_000;
  const doState = new FakeDoState();
  const { env, r2 } = createFakeEnv();
  const sector = new SectorDO(doState, env, defaultSectorKernel, () => clock);

  await sector.initialize("s01-sf-bay", [makeUnit({ lifecycle: "SEALED_STANDBY" })]);
  expect(r2.objects.has("snapshots/s01-sf-bay/bootstrap.json")).toBe(true);
  expect(doState.alarmMs).toBe(clock + SUBTICK_INTERVAL_MS);

  // Simulate lost alarm -> incoming fetch must self-heal alarm immediately.
  doState.alarmMs = null;
  const statusRes = await sector.fetch(new Request("https://sector.internal/status"));
  expect(statusRes.status).toBe(200);
  expect(doState.alarmMs).toBe(clock + SUBTICK_INTERVAL_MS);

  // Attach spectator socket via serializeAttachment.
  const spectatorWs = new FakeHibernatableWebSocket();
  await sector.handleWebSocketUpgrade(spectatorWs, "spectator", null);
  expect(readSocketAttachment(spectatorWs)).toEqual({ role: "spectator", unit_id: null, cursor_subtick: 0 });

  // Alarm runs while all units are SEALED_STANDBY -> transitions to IDLE_SLEEP and deletes alarm ($0 compute).
  clock += SUBTICK_INTERVAL_MS;
  await sector.alarm();
  expect(doState.alarmMs).toBeNull();
  const afterIdle: unknown = await (await sector.fetch(new Request("https://sector.internal/status"))).json();
  expect(isRecord(afterIdle) ? afterIdle["mode"] : undefined).toBe("IDLE_SLEEP");
  expect(spectatorWs.sent.length).toBe(1);
});

test("SectorDO enforces wake_nonce idempotency across duplicate TURN_SUBMIT frames", async () => {
  const clock = 1_700_000_000_000;
  const doState = new FakeDoState();
  const { env } = createFakeEnv();
  const sector = new SectorDO(doState, env, defaultSectorKernel, () => clock);

  await sector.initialize("s01-sf-bay", [
    makeUnit({ wake_nonce: "unit-04:10", wake_lock_until_ms: clock + 45_000, daily_token_hold: 300 }),
  ]);

  const first = await sector.submitTurnResult({
    unit_id: "unit-04",
    wake_nonce: "unit-04:10",
    thought: "Surveying south ruin.",
    tool_calls: [{ id: "c1", name: "survey", arguments: { radius: 1 } }],
    actual_tokens: 240,
  });
  expect(first).toEqual({ accepted: true });

  const duplicate = await sector.submitTurnResult({
    unit_id: "unit-04",
    wake_nonce: "unit-04:10",
    thought: "Duplicate delivery.",
    tool_calls: [],
    actual_tokens: 240,
  });
  expect(duplicate).toEqual({ accepted: false, reason: "stale_or_unknown_wake_nonce" });
});

function makeWakePayload() {
  return {
    sector_id: "s01-sf-bay",
    unit_id: "unit-01",
    wake_nonce: "unit-01:42",
    model: "@cf/ibm-granite/granite-4.0-h-micro",
    system_prompt: "[REVIRRA PROJECT // ARCHIVE-27]",
    telemetry: "power 81%",
    rf_inbox: [],
    tools: [],
    max_tokens: 512,
    estimated_tokens: 300,
  };
}

test("Queue consumer enforces AI Gateway collectLog:false, settles turns, and records DLQ into D1", async () => {
  const { env, d1, aiCalls } = createFakeEnv();
  d1.execSchema(MIGRATION_SQL);
  let submittedBody = "";
  env.SECTOR_DO = {
    getByName: () => ({
      fetch: async (req) => {
        submittedBody = await req.text();
        return new Response(JSON.stringify({ accepted: true }), { status: 200 });
      },
    }),
  };

  let acked = 0;
  const payload = makeWakePayload();
  await handleWakeQueueBatch(
    { queue: "revirra-wake-prod", messages: [{ id: "m1", body: payload, attempts: 1, ack: () => void (acked += 1), retry: () => undefined }] },
    env,
    { random: () => 0 },
  );
  expect(acked).toBe(1);
  expect(aiCalls[0]?.options?.gateway?.collectLog).toBe(false);
  expect(JSON.parse(submittedBody)).toMatchObject({ unit_id: "unit-01", wake_nonce: "unit-01:42", actual_tokens: 150 });

  await handleWakeQueueBatch(
    { queue: "revirra-wake-dlq-prod", messages: [{ id: "m2", body: payload, attempts: 3, ack: () => void (acked += 1), retry: () => undefined }] },
    env,
    { now: () => 1_700_000_000_000 },
  );
  expect(acked).toBe(2);
  const dlqRow = await d1.prepare("SELECT dlq_id, wake_nonce FROM dead_letters WHERE wake_nonce = ?").bind("unit-01:42").first();
  expect(dlqRow).toEqual({ dlq_id: "revirra-wake-dlq-prod:m2", wake_nonce: "unit-01:42" });
});
