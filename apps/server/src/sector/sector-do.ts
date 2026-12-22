/**
 * `SectorDO`: sharded single-writer Durable Object running the 15s sub-tick loop,
 * `IDLE_SLEEP` vs `ACTIVE_PACING`, self-healing alarm watchdog, Hibernatable spectator
 * WebSockets and R2/D1 batch flushes.
 */

import type { DoStateLike, Env, HibernatableWebSocketLike } from "../cf-types.ts";
import { appendHighlights } from "../db/repository.ts";
import { jsonResponse } from "../util.ts";
import { armNextAlarm, ensureAlarmWatchdog } from "./alarm-mux.ts";
import { createGenesisKernel } from "./genesis.ts";
import { SectorKernel } from "./kernel-adapter.ts";
import { readKernelSnapshot, saveKernelSnapshot } from "./kernel-snapshot.ts";
import { routeSectorDevRpc } from "./sector-dev-rpc.ts";
import { routeSectorRpc, type SectorRpcHost } from "./sector-rpc.ts";
import type { SectorEffects, SectorMode } from "./sector-types.ts";
import { publishWebSnapshots } from "./snapshots.ts";
import { ensureSectorSchema, readSectorMode, writeSectorMode } from "./storage.ts";
import { TelemetryWaiters } from "./telemetry-waiters.ts";
import { acceptSpectatorSocket, broadcastSpectatorDiff } from "./ws-hub.ts";
import { createWebSocketUpgradeResponse } from "./ws-upgrade.ts";

/** R2 bootstrap/highlights/chronicle are rewritten at most this often (live viewers use the socket). */
const SNAPSHOT_MIN_INTERVAL_MS = 30_000;

export class SectorDO {
  private readonly ctx: DoStateLike;
  private readonly env: Env;
  private readonly now: () => number;
  private readonly waiters = new TelemetryWaiters();
  private kernel: SectorKernel | null;
  private mode: SectorMode = "UNINITIALIZED";
  private hydrated = false;
  private lastPublishMs = 0;

  constructor(ctx: DoStateLike, env: Env, kernel: SectorKernel | null = null, now: () => number = () => Date.now()) {
    this.ctx = ctx;
    this.env = env;
    this.kernel = kernel;
    this.now = now;
  }

  /** Restores the persisted world, or builds it from the baked R2 pack on first boot. */
  private async ensureHydrated(): Promise<SectorKernel | null> {
    if (this.hydrated && this.kernel) return this.kernel;
    return this.ctx.blockConcurrencyWhile(async () => {
      if (!this.hydrated) {
        ensureSectorSchema(this.ctx.storage);
        this.mode = readSectorMode(this.ctx.storage);
        const saved = this.kernel ? null : readKernelSnapshot(this.ctx.storage);
        if (saved) this.kernel = SectorKernel.fromSnapshot(saved);
        this.hydrated = true;
      }
      this.kernel ??= await createGenesisKernel(this.env.WORLD_BUCKET, this.env.DEFAULT_SECTOR_ID, this.now());
      if (this.kernel && this.mode === "UNINITIALIZED") await this.persistFirstBoot(this.kernel);
      return this.kernel;
    });
  }

  private async persistFirstBoot(kernel: SectorKernel): Promise<void> {
    this.mode = "IDLE_SLEEP";
    this.save(kernel);
    await this.publishSnapshots(kernel, this.now(), true);
  }

  private save(kernel: SectorKernel): void {
    writeSectorMode(this.ctx.storage, this.mode);
    saveKernelSnapshot(this.ctx.storage, kernel.snapshotEnvelope());
  }

  private async wake(kernel: SectorKernel, nowMs: number): Promise<void> {
    if (this.mode === "ACTIVE_PACING") return;
    this.mode = "ACTIVE_PACING";
    writeSectorMode(this.ctx.storage, this.mode);
    await armNextAlarm(this.ctx.storage, this.mode, nowMs, kernel.getAlarmIntervalMs());
  }

  async alarm(): Promise<void> {
    const kernel = await this.ensureHydrated();
    if (!kernel) return;
    const nowMs = this.now();
    try {
      this.mode = "ACTIVE_PACING";
      const effects = kernel.stepSubtick(nowMs);
      if (effects.idle) this.mode = "IDLE_SLEEP";
      await this.commit(kernel, effects, nowMs);
    } finally {
      await armNextAlarm(this.ctx.storage, this.mode, nowMs, kernel.getAlarmIntervalMs());
    }
  }

  private async commit(kernel: SectorKernel, effects: SectorEffects, nowMs: number): Promise<void> {
    this.save(kernel);
    broadcastSpectatorDiff(this.ctx, () => kernel.buildSpectatorDiff(nowMs), kernel.state.clock.subtickCount);
    this.waiters.notify();
    if (effects.highlights.length > 0) await this.archiveHighlights(kernel, effects, nowMs);
    await this.publishSnapshots(kernel, nowMs, this.mode === "IDLE_SLEEP");
  }

  private async archiveHighlights(kernel: SectorKernel, effects: SectorEffects, nowMs: number): Promise<void> {
    await appendHighlights(
      this.env.DB,
      effects.highlights.map((h) => ({
        ...h,
        highlight_id: `${h.highlight_id}@${String(nowMs)}`,
        sector_id: kernel.state.sectorId,
        subtick: kernel.state.clock.subtickCount,
        epoch_iso: kernel.epochIso,
        created_at_ms: nowMs,
      })),
    );
  }

  private async publishSnapshots(kernel: SectorKernel, nowMs: number, force: boolean): Promise<void> {
    if (!force && nowMs - this.lastPublishMs < SNAPSHOT_MIN_INTERVAL_MS) return;
    this.lastPublishMs = nowMs;
    await publishWebSnapshots(this.env.WORLD_BUCKET, kernel.state.sectorId, kernel.buildWebSnapshots());
  }

  async handleSpectatorUpgrade(ws: HibernatableWebSocketLike): Promise<void> {
    const kernel = await this.ensureHydrated();
    if (!kernel) return;
    await this.wake(kernel, this.now());
    acceptSpectatorSocket(this.ctx, ws, kernel.state.clock.subtickCount);
  }

  private rpcHost(kernel: SectorKernel, nowMs: number): SectorRpcHost {
    return {
      storage: this.ctx.storage,
      kernel,
      nowMs,
      wake: () => this.wake(kernel, nowMs),
      waitForNews: (unitId, maxWaitMs) => this.waiters.wait(() => kernel.hasUnread(unitId), maxWaitMs),
      commit: (effects) => this.commit(kernel, effects, nowMs),
      publish: () => this.publishSnapshots(kernel, nowMs, true),
    };
  }

  async fetch(request: Request): Promise<Response> {
    const kernel = await this.ensureHydrated();
    if (!kernel) return jsonResponse({ error: "sector_not_ready" }, 503);
    const nowMs = this.now();
    await ensureAlarmWatchdog(this.ctx.storage, this.mode, nowMs, kernel.getAlarmIntervalMs());
    const url = new URL(request.url);
    if (request.headers.get("upgrade")?.toLowerCase() === "websocket") {
      return createWebSocketUpgradeResponse((ws) => this.handleSpectatorUpgrade(ws));
    }
    if (request.method === "GET" && url.pathname === "/status") {
      return jsonResponse({ sector_id: kernel.state.sectorId, mode: this.mode, subtick: kernel.state.clock.subtickCount, units: Object.keys(kernel.state.agents).length });
    }
    const host = this.rpcHost(kernel, nowMs);
    const res = (await routeSectorRpc(request, url, host)) ?? (await routeSectorDevRpc(request, url, host));
    return res ?? jsonResponse({ error: "not_found" }, 404);
  }
}
