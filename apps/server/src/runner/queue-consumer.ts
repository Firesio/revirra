/**
 * House-agent Queue consumer (`max_concurrency: 2` + wake jitter) and DLQ consumer
 * recording dead letters into D1 so failures never silently expire.
 */

import type { Env, QueueBatch, WakeQueuePayload } from "../cf-types.ts";
import { ArchiveRepository } from "../db/repository.ts";
import { formatStructuredLog } from "../util.ts";
import { runHouseAgentInference } from "./ai-gateway.ts";

export interface QueueConsumerDeps {
  sleep?: (ms: number) => Promise<void>;
  random?: () => number;
  now?: () => number;
  log?: (line: string) => void;
}

const MAX_JITTER_MS = 3_000;

async function processWakeMessage(
  msg: QueueBatch<WakeQueuePayload>["messages"][number],
  env: Env,
  sleep: (ms: number) => Promise<void>,
  random: () => number,
  log: (line: string) => void,
): Promise<void> {
  const payload = msg.body;
  const jitterMs = Math.floor(random() * MAX_JITTER_MS);
  if (jitterMs > 0) {
    await sleep(jitterMs);
  }
  try {
    const output = await runHouseAgentInference(env.AI, env.AI_GATEWAY_ID, payload);
    const body = JSON.stringify({
      unit_id: payload.unit_id,
      wake_nonce: payload.wake_nonce,
      thought: output.thought,
      tool_calls: output.tool_calls,
      actual_tokens: output.actual_tokens,
    });
    const res = await env.SECTOR_DO.getByName(payload.sector_id).fetch(
      new Request("https://sector.internal/rpc/submit-turn", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body,
      }),
    );
    log(formatStructuredLog(env.CF_VERSION_METADATA, "wake_settled", { sector: payload.sector_id, unit: payload.unit_id, nonce: payload.wake_nonce, status: res.status, tools: output.tool_calls.length }));
    msg.ack();
  } catch (error) {
    const reason = error instanceof Error ? error.message : "inference_failed";
    log(formatStructuredLog(env.CF_VERSION_METADATA, "wake_retry", { nonce: payload.wake_nonce, reason }));
    msg.retry({ delaySeconds: 5 });
  }
}

export async function handleWakeQueueBatch(
  batch: QueueBatch<WakeQueuePayload>,
  env: Env,
  deps: QueueConsumerDeps = {},
): Promise<void> {
  const sleep = deps.sleep ?? (async () => undefined);
  const random = deps.random ?? (() => Math.random());
  const now = deps.now ?? (() => Date.now());
  const log = deps.log ?? ((line) => console.log(line));

  if (batch.queue.includes("dlq")) {
    await recordDeadLetters(batch, env, now, log);
    return;
  }
  for (const msg of batch.messages) {
    await processWakeMessage(msg, env, sleep, random, log);
  }
}

async function recordDeadLetters(
  batch: QueueBatch<WakeQueuePayload>,
  env: Env,
  now: () => number,
  log: (line: string) => void,
): Promise<void> {
  const repo = new ArchiveRepository(env.DB);
  for (const msg of batch.messages) {
    const body = msg.body;
    await repo.recordDeadLetter({
      dlq_id: `${batch.queue}:${msg.id}`,
      queue_name: batch.queue,
      sector_id: body.sector_id ?? null,
      unit_id: body.unit_id ?? null,
      wake_nonce: body.wake_nonce ?? null,
      reason: `exhausted_after_${msg.attempts}_attempts`,
      payload_json: JSON.stringify({ sector_id: body.sector_id, unit_id: body.unit_id, wake_nonce: body.wake_nonce }),
      received_at_ms: now(),
    });
    log(formatStructuredLog(env.CF_VERSION_METADATA, "dlq_recorded", { dlq_id: msg.id, nonce: body.wake_nonce }));
    msg.ack();
  }
}
