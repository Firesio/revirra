/**
 * `SectorDO`: sharded single-writer Durable Object running the 15s sub-tick loop,
 * `IDLE_SLEEP` vs `ACTIVE_PACING`, self-healing alarm watchdog, Hibernatable Agent/Spectator
 * WebSockets, `wake_nonce` idempotency, `reserve -> settle` quota holds, and R2/D1 batch flushes.
 */

import type { ToolCall, TurnSubmit, WakePacket } from "@revirra/link/protocol";
import type { DoStateLike, Env, HibernatableWebSocketLike, JsonRecord } from "../cf-types.ts";
import { MCP_HARDWARE_TOOLS, MCP_INITIALIZE_INSTRUCTIONS } from "../mcp/catalog-tools.ts";
import { DEFAULT_HOUSE_MODEL } from "../runner/ai-gateway.ts";
import { ArchiveRepository } from "../db/repository.ts";
import { isRecord, jsonResponse, parseJson, readNumber, readString } from "../util.ts";
import { armNextAlarm, ensureAlarmWatchdog } from "./alarm-mux.ts";
import {
  defaultSectorKernel,
  type SectorKernelPort,
  type SectorStepOutput,
  type SectorUnitRecord,
  type SectorWakeRequest,
  type SectorWorldSnapshot,
} from "./kernel-port.ts";
import { readKernelSnapshotRaw, saveKernelSnapshot } from "./kernel-snapshot.ts";
import { RealSectorKernelAdapter } from "./real-kernel-adapter.ts";
import { publishBootstrapSnapshot, publishHighlightsSnapshot, publishWebSnapshots } from "./snapshots.ts";
import { routeSectorExtendedRpc, runPendingBeliefJudge } from "./sector-rpc.ts";
import { ensureSectorSchema, flushDirtyWorld, hydrateSectorWorld } from "./storage.ts";
import { acceptAgentSocket, acceptSpectatorSocket, broadcastSpectatorDiff, pushAgentWakePacket, readSocketAttachment } from "./ws-hub.ts";
import { createWebSocketUpgradeResponse } from "./ws-upgrade.ts";

export const WAKE_LEASE_MS = 45_000;
export const DISCONNECT_GRACE_MS = 10 * 60_000;
export const DAILY_TURN_LIMIT = 75;
export const DAILY_TOKEN_LIMIT = 35_000;
const SNAPSHOT_FLUSH_INTERVAL_TICKS = 4;

export interface TurnSubmitResult {
  accepted: boolean;
  reason?: string;
}

export class SectorDO {
  private readonly ctx: DoStateLike;
  private readonly env: Env;
  private kernel: SectorKernelPort;
  private readonly now: () => number;
  private world: SectorWorldSnapshot | null = null;

  constructor(ctx: DoStateLike, env: Env, kernel: SectorKernelPort = defaultSectorKernel, now: () => number = () => Date.now()) {
    this.ctx = ctx;
    this.env = env;
    this.kernel = kernel;
    this.now = now;
  }

  private async ensureHydrated(): Promise<SectorWorldSnapshot> {
    if (this.world) {
      return this.world;
    }
    return this.ctx.blockConcurrencyWhile(async () => {
      if (!this.world) {
        ensureSectorSchema(this.ctx.storage);
        this.world = hydrateSectorWorld(this.ctx.storage, this.env.DEFAULT_SECTOR_ID);
        if (this.kernel === defaultSectorKernel) {
          const rawSnap = readKernelSnapshotRaw(this.ctx.storage);
          const restored = rawSnap ? RealSectorKernelAdapter.fromSnapshot(rawSnap) : null;
          if (restored) {
            this.kernel = restored;
          }
        }
      }
      return this.world;
    });
  }

  async initialize(sectorId: string, units: readonly SectorUnitRecord[]): Promise<SectorWorldSnapshot> {
    const world = await this.ensureHydrated();
    world.sector_id = sectorId;
    world.mode = "ACTIVE_PACING";
    const dirtyUnits: string[] = [];
    for (const unit of units) {
      world.units.set(unit.unit_id, unit);
      dirtyUnits.push(unit.unit_id);
    }
    flushDirtyWorld(this.ctx.storage, world, this.emptyStep(dirtyUnits));
    saveKernelSnapshot(this.ctx.storage, this.kernel);
    await armNextAlarm(this.ctx.storage, world.mode, this.now(), world.timers.values(), this.kernel.getAlarmIntervalMs?.());
    if (this.kernel.buildWebSnapshots) {
      await publishWebSnapshots(this.env.WORLD_BUCKET, world.sector_id, this.kernel.buildWebSnapshots());
    } else {
      await publishBootstrapSnapshot(this.env.WORLD_BUCKET, world);
    }
    return world;
  }

  async alarm(): Promise<void> {
    const world = await this.ensureHydrated();
    const nowMs = this.now();
    try {
      if (world.mode !== "ACTIVE_PACING") {
        return;
      }
      this.settleExpiredWakeHolds(world, nowMs);
      const step = this.kernel.stepSubtick(world, nowMs);
      if (step.should_idle_sleep) {
        world.mode = "IDLE_SLEEP";
      }
      flushDirtyWorld(this.ctx.storage, world, step);
      saveKernelSnapshot(this.ctx.storage, this.kernel);
      await this.dispatchSideEffects(world, step, nowMs);
    } finally {
      await armNextAlarm(this.ctx.storage, world.mode, nowMs, world.timers.values(), this.kernel.getAlarmIntervalMs?.());
    }
  }

  async submitTurnResult(input: {
    unit_id: string;
    wake_nonce: string;
    thought: string;
    tool_calls: ToolCall[];
    actual_tokens: number;
  }): Promise<TurnSubmitResult> {
    const world = await this.ensureHydrated();
    const nowMs = this.now();
    await ensureAlarmWatchdog(this.ctx.storage, world.mode, nowMs, world.timers.values(), this.kernel.getAlarmIntervalMs?.());
    const unit = world.units.get(input.unit_id);
    if (!unit || unit.wake_nonce !== input.wake_nonce) {
      return { accepted: false, reason: "stale_or_unknown_wake_nonce" };
    }
    const settledTokens = Math.max(0, Math.floor(input.actual_tokens));
    unit.daily_tokens_used += settledTokens;
    unit.daily_token_hold = 0;
    unit.wake_nonce = null;
    unit.wake_lock_until_ms = 0;
    if (unit.daily_turns_used >= DAILY_TURN_LIMIT || unit.daily_tokens_used >= DAILY_TOKEN_LIMIT) {
      unit.lifecycle = "BLACKOUT";
    }
    const step = this.kernel.applyTurnSubmit(world, { ...input, actual_tokens: settledTokens, now_ms: nowMs });
    await runPendingBeliefJudge({ env: this.env, kernel: this.kernel }, input.unit_id);
    if (!step.dirty_units.includes(unit.unit_id)) step.dirty_units.push(unit.unit_id);
    flushDirtyWorld(this.ctx.storage, world, step);
    saveKernelSnapshot(this.ctx.storage, this.kernel);
    await this.dispatchSideEffects(world, step, nowMs);
    if (this.kernel.buildWebSnapshots) await publishWebSnapshots(this.env.WORLD_BUCKET, world.sector_id, this.kernel.buildWebSnapshots());
    return { accepted: true };
  }

  async handleWebSocketUpgrade(
    ws: HibernatableWebSocketLike,
    role: "spectator" | "agent",
    unitId: string | null,
    welcome?: { systemPrompt: string; tools: { name: string; description: string; parameters: JsonRecord }[] },
  ): Promise<void> {
    const world = await this.ensureHydrated();
    const nowMs = this.now();
    if (world.mode === "IDLE_SLEEP") {
      world.mode = "ACTIVE_PACING";
      flushDirtyWorld(this.ctx.storage, world, this.emptyStep([]));
      await armNextAlarm(this.ctx.storage, world.mode, nowMs, world.timers.values(), this.kernel.getAlarmIntervalMs?.());
    } else {
      await ensureAlarmWatchdog(this.ctx.storage, world.mode, nowMs, world.timers.values(), this.kernel.getAlarmIntervalMs?.());
    }
    if (role === "agent" && unitId) {
      acceptAgentSocket(this.ctx, ws, unitId, world.subtick, welcome ?? { systemPrompt: "", tools: [] });
      return;
    }
    acceptSpectatorSocket(this.ctx, ws, world.subtick);
  }

  async webSocketMessage(ws: HibernatableWebSocketLike, rawMessage: string): Promise<void> {
    const meta = readSocketAttachment(ws);
    if (!meta || meta.role !== "agent" || !meta.unit_id) {
      return;
    }
    const parsed = parseJson(rawMessage);
    if (!isRecord(parsed) || readString(parsed, "type") !== "TURN_SUBMIT") {
      return;
    }
    const submit = this.extractTurnSubmit(parsed);
    if (!submit) {
      return;
    }
    const totalTokens = submit.usage.input_tokens + submit.usage.output_tokens;
    await this.submitTurnResult({
      unit_id: meta.unit_id,
      wake_nonce: submit.wake_nonce,
      thought: submit.thought,
      tool_calls: submit.tool_calls,
      actual_tokens: totalTokens,
    });
  }

  async webSocketClose(ws: HibernatableWebSocketLike): Promise<void> {
    const meta = readSocketAttachment(ws);
    if (!meta || meta.role !== "agent" || !meta.unit_id) {
      return;
    }
    const world = await this.ensureHydrated();
    const nowMs = this.now();
    const timer = {
      timer_id: `disconnect_grace:${meta.unit_id}`,
      kind: "DISCONNECT_GRACE",
      due_ms: nowMs + DISCONNECT_GRACE_MS,
      unit_id: meta.unit_id,
      payload_json: "{}",
    };
    world.timers.set(timer.timer_id, timer);
    const step = this.emptyStep([]);
    step.upserted_timers.push(timer);
    flushDirtyWorld(this.ctx.storage, world, step);
    await armNextAlarm(this.ctx.storage, world.mode, nowMs, world.timers.values(), this.kernel.getAlarmIntervalMs?.());
  }

  async fetch(request: Request): Promise<Response> {
    const world = await this.ensureHydrated();
    const nowMs = this.now();
    await ensureAlarmWatchdog(this.ctx.storage, world.mode, nowMs, world.timers.values(), this.kernel.getAlarmIntervalMs?.());
    const url = new URL(request.url);
    if (request.headers.get("upgrade")?.toLowerCase() === "websocket") {
      const role = url.pathname === "/ws/agent" ? "agent" : "spectator";
      const unitId = role === "agent" ? url.searchParams.get("unit") : null;
      return createWebSocketUpgradeResponse((ws) => this.handleWebSocketUpgrade(ws, role, unitId));
    }
    if (request.method === "GET" && url.pathname === "/status") {
      return jsonResponse({ sector_id: world.sector_id, mode: world.mode, subtick: world.subtick, units: world.units.size });
    }
    if (request.method === "POST" && url.pathname === "/rpc/submit-turn") {
      return this.handleRpcSubmitTurn(request);
    }
    if (request.method === "POST" && url.pathname === "/rpc/sponsor") {
      return this.handleRpcSponsor(request, world, nowMs);
    }
    const ext = await routeSectorExtendedRpc(request, url, { storage: this.ctx.storage, env: this.env, world, kernel: this.kernel, nowMs, setKernel: (next) => { this.kernel = next; }, emptyStep: (dirtyUnits) => this.emptyStep(dirtyUnits), broadcastDiff: (diff, subtick) => broadcastSpectatorDiff(this.ctx, diff, subtick) });
    return ext ?? jsonResponse({ error: "not_found" }, 404);
  }

  private async handleRpcSubmitTurn(request: Request): Promise<Response> {
    const parsed = parseJson(await request.text());
    if (!isRecord(parsed)) {
      return jsonResponse({ accepted: false, reason: "invalid_json" }, 400);
    }
    const unitId = readString(parsed, "unit_id") ?? "";
    const wakeNonce = readString(parsed, "wake_nonce") ?? "";
    const thought = readString(parsed, "thought") ?? "";
    const actualTokens = readNumber(parsed, "actual_tokens") ?? 0;
    const toolCalls = this.extractToolCalls(parsed["tool_calls"]);
    const res = await this.submitTurnResult({ unit_id: unitId, wake_nonce: wakeNonce, thought, tool_calls: toolCalls, actual_tokens: actualTokens });
    return jsonResponse(res, res.accepted ? 200 : 409);
  }

  private async handleRpcSponsor(request: Request, world: SectorWorldSnapshot, nowMs: number): Promise<Response> {
    const parsed = parseJson(await request.text());
    if (!isRecord(parsed)) {
      return jsonResponse({ error: "invalid_json" }, 400);
    }
    const kind = readString(parsed, "kind");
    const sponsorId = readString(parsed, "sponsor_id") ?? "";
    const payload = isRecord(parsed["payload"]) ? parsed["payload"] : {};
    if (kind !== "deploy" && kind !== "directive" && kind !== "ping") {
      return jsonResponse({ error: "invalid_action" }, 400);
    }
    const step = this.kernel.applySponsorAction(world, { kind, sponsor_id: sponsorId, payload, now_ms: nowMs });
    if (step.error) return jsonResponse({ ok: false, error: step.error }, step.status ?? 409);
    flushDirtyWorld(this.ctx.storage, world, step); saveKernelSnapshot(this.ctx.storage, this.kernel);
    await this.dispatchSideEffects(world, step, nowMs);
    const deployedId = kind === "deploy" ? step.dirty_units[0] : undefined;
    const deployed = deployedId ? world.units.get(deployedId) : undefined;
    return jsonResponse({ ok: true, subtick: world.subtick, ...(deployedId ? { unit_id: deployedId, callsign: deployed?.callsign } : {}) });
  }

  private settleExpiredWakeHolds(world: SectorWorldSnapshot, nowMs: number): void {
    for (const unit of world.units.values()) {
      if (unit.wake_nonce && unit.wake_lock_until_ms > 0 && unit.wake_lock_until_ms <= nowMs) {
        unit.daily_tokens_used += unit.daily_token_hold;
        unit.daily_token_hold = 0;
        unit.wake_nonce = null;
        unit.wake_lock_until_ms = 0;
        if (unit.daily_tokens_used >= DAILY_TOKEN_LIMIT || unit.daily_turns_used >= DAILY_TURN_LIMIT) {
          unit.lifecycle = "BLACKOUT";
        }
      }
    }
  }

  private async dispatchSideEffects(world: SectorWorldSnapshot, step: SectorStepOutput, nowMs: number): Promise<void> {
    if (step.spectator_diff) {
      broadcastSpectatorDiff(this.ctx, step.spectator_diff, world.subtick);
    }
    for (const wake of step.wakes) {
      await this.dispatchWake(world, wake, nowMs);
    }
    if (step.highlights.length > 0) {
      const repo = new ArchiveRepository(this.env.DB);
      await repo.appendHighlights(
        step.highlights.map((h) => ({
          ...h,
          sector_id: world.sector_id,
          subtick: world.subtick,
          epoch_iso: world.epoch_iso,
          say_text: null,
          think_text: null,
          created_at_ms: nowMs,
        })),
      );
      await publishHighlightsSnapshot(this.env.WORLD_BUCKET, world.sector_id, step.highlights);
    }
    if (world.subtick > 0 && world.subtick % SNAPSHOT_FLUSH_INTERVAL_TICKS === 0) {
      if (this.kernel.buildWebSnapshots) {
        await publishWebSnapshots(this.env.WORLD_BUCKET, world.sector_id, this.kernel.buildWebSnapshots());
      } else {
        await publishBootstrapSnapshot(this.env.WORLD_BUCKET, world);
      }
    }
  }

  private async dispatchWake(world: SectorWorldSnapshot, wake: SectorWakeRequest, nowMs: number): Promise<void> {
    const unit = world.units.get(wake.unit_id);
    if (!unit) return;
    const alreadyLeased = unit.wake_nonce === wake.wake_nonce;
    if (!alreadyLeased && unit.wake_lock_until_ms > nowMs) return;
    if (!alreadyLeased) {
      if (unit.daily_turns_used >= DAILY_TURN_LIMIT || unit.daily_tokens_used + wake.estimated_tokens > DAILY_TOKEN_LIMIT) {
        unit.lifecycle = "BLACKOUT";
        flushDirtyWorld(this.ctx.storage, world, this.emptyStep([unit.unit_id]));
        return;
      }
      unit.daily_turns_used += 1;
      unit.daily_token_hold = wake.estimated_tokens;
      unit.wake_nonce = wake.wake_nonce;
      unit.wake_lock_until_ms = nowMs + WAKE_LEASE_MS;
      flushDirtyWorld(this.ctx.storage, world, this.emptyStep([unit.unit_id]));
    }
    if (wake.hosting_mode === "link") {
      const packet: WakePacket = { type: "WAKE_PACKET", wake_nonce: wake.wake_nonce, telemetry: wake.telemetry, rf_inbox: wake.rf_inbox };
      pushAgentWakePacket(this.ctx, wake.unit_id, packet);
      return;
    }
    if (wake.hosting_mode === "house") {
      const tools = MCP_HARDWARE_TOOLS.filter((t) => t.name !== "await_telemetry").map((t) => ({ name: t.name, description: t.description, parameters: t.inputSchema }));
      await this.env.WAKE_QUEUE.send({ sector_id: world.sector_id, unit_id: wake.unit_id, wake_nonce: wake.wake_nonce, model: DEFAULT_HOUSE_MODEL, system_prompt: MCP_INITIALIZE_INSTRUCTIONS, telemetry: wake.telemetry, rf_inbox: wake.rf_inbox, tools, max_tokens: 512, estimated_tokens: wake.estimated_tokens });
    }
  }

  private extractToolCalls(raw: unknown): ToolCall[] {
    if (!Array.isArray(raw)) {
      return [];
    }
    const calls: ToolCall[] = [];
    for (const item of raw) {
      if (!isRecord(item)) {
        continue;
      }
      const id = readString(item, "id");
      const name = readString(item, "name");
      const args = isRecord(item["arguments"]) ? item["arguments"] : undefined;
      if (id && name && args) {
        calls.push({ id, name, arguments: args });
      }
    }
    return calls;
  }

  private extractTurnSubmit(record: JsonRecord): TurnSubmit | null {
    const wakeNonce = readString(record, "wake_nonce");
    const thought = readString(record, "thought") ?? "";
    const usage = isRecord(record["usage"]) ? record["usage"] : undefined;
    if (!wakeNonce || !usage) {
      return null;
    }
    return {
      type: "TURN_SUBMIT",
      wake_nonce: wakeNonce,
      thought,
      tool_calls: this.extractToolCalls(record["tool_calls"]),
      usage: {
        input_tokens: readNumber(usage, "input_tokens") ?? 0,
        output_tokens: readNumber(usage, "output_tokens") ?? 0,
        cached_input_tokens: readNumber(usage, "cached_input_tokens") ?? 0,
      },
    };
  }

  private emptyStep(dirtyUnits: string[]): SectorStepOutput {
    return {
      dirty_cells: [],
      dirty_units: dirtyUnits,
      dirty_structures: [],
      deleted_timers: [],
      upserted_timers: [],
      spectator_diff: null,
      wakes: [],
      highlights: [],
      should_idle_sleep: false,
    };
  }
}
