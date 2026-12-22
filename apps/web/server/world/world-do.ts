/**
 * `WorldDO`: the one Durable Object holding the Earth. It runs the 15 s sub-tick loop while
 * somebody is active, sleeps otherwise, and keeps only the ground near chassis and structures
 * in memory.
 */

import type { DoStateLike, Env, HibernatableWebSocketLike } from "../cf-types.ts";
import { jsonResponse } from "../util.ts";
import { armNextAlarm, ensureAlarmWatchdog } from "./alarm-mux.ts";
import { GroundLoader } from "./ground-loader.ts";
import { PlaceNames } from "./place-names.ts";
import { readPublicDetail } from "./public-detail.ts";
import { publishWorldSnapshot } from "./snapshots.ts";
import { TelemetryWaiters } from "./telemetry-waiters.ts";
import { TerrainTiles } from "./terrain-tiles.ts";
import { WorldDiffFeed, buildWorldSnapshot } from "./web-world.ts";
import { routeWorldDevRpc } from "./world-dev-rpc.ts";
import { WorldKernel } from "./world-kernel.ts";
import { routeWorldRpc, type WorldRpcHost } from "./world-rpc.ts";
import { WorldStore } from "./world-store.ts";
import type { WorldMode } from "./world-types.ts";
import { acceptSpectatorSocket, broadcastToSpectators, countSpectators } from "./ws-hub.ts";
import { createWebSocketUpgradeResponse } from "./ws-upgrade.ts";

/** Decides what lies in the ground. Another value is another Earth. */
const WORLD_SEED = 2427;
/** The R2 snapshot is rewritten at most this often: live viewers use the socket. */
const SNAPSHOT_MIN_INTERVAL_MS = 30_000;

interface World {
  readonly kernel: WorldKernel;
  readonly names: PlaceNames;
}

export class WorldDO {
  private readonly ctx: DoStateLike;
  private readonly env: Env;
  private readonly now: () => number;
  private readonly store: WorldStore;
  private readonly tiles: TerrainTiles;
  private readonly ground: GroundLoader;
  private readonly waiters = new TelemetryWaiters();
  private readonly diffs = new WorldDiffFeed();
  private world: World | null = null;
  private mode: WorldMode = "UNINITIALIZED";
  private lastPublishMs = 0;

  constructor(ctx: DoStateLike, env: Env, now: () => number = () => Date.now()) {
    this.ctx = ctx;
    this.env = env;
    this.now = now;
    this.store = new WorldStore(ctx.storage);
    this.tiles = new TerrainTiles(env.ASSETS);
    this.ground = new GroundLoader(this.tiles, this.store);
  }

  /** Restores the saved world, or starts an untouched Earth on first boot. */
  private async wakeWorld(): Promise<World> {
    if (this.world) return this.world;
    return this.ctx.blockConcurrencyWhile(async () => {
      if (this.world) return this.world;
      const names = await PlaceNames.load(this.env.ASSETS);
      const describePlace = names.describer();
      const saved = this.store.readWorld();
      const kernel = saved
        ? WorldKernel.restore(saved, this.store.readCharted(), describePlace)
        : new WorldKernel({ seed: WORLD_SEED, startRealTimeMs: this.now(), describePlace });
      await this.ground.cover(() => kernel.state, this.store.readAliveCells(), this.now());
      this.mode = this.store.readMode();
      this.world = { kernel, names };
      if (!saved) {
        this.mode = "IDLE_SLEEP";
        this.save(kernel);
        await this.publish(kernel, this.now(), true);
      }
      return this.world;
    });
  }

  private save(kernel: WorldKernel): void {
    const changes = kernel.takeChanges();
    this.store.writeMode(this.mode);
    this.store.save(changes);
    this.diffs.touchGround([...changes.ground.map((c) => c.h3Index), ...changes.charted.map((c) => c.h3), ...kernel.state.dirtyStructures.flatMap((id) => kernel.state.structures[id]?.h3Index ?? [])], this.now());
  }

  private async startPacing(kernel: WorldKernel, nowMs: number): Promise<void> {
    if (this.mode === "ACTIVE_PACING") return;
    this.mode = "ACTIVE_PACING";
    this.store.writeMode(this.mode);
    await armNextAlarm(this.ctx.storage, this.mode, nowMs, kernel.getAlarmIntervalMs());
  }

  async alarm(): Promise<void> {
    const { kernel } = await this.wakeWorld();
    const nowMs = this.now();
    try {
      this.mode = "ACTIVE_PACING";
      await this.ground.cover(() => kernel.state, [], nowMs);
      kernel.stepSubtick(nowMs);
      if (kernel.isIdle) this.mode = "IDLE_SLEEP";
      await this.commit(kernel, nowMs);
    } finally {
      await armNextAlarm(this.ctx.storage, this.mode, nowMs, kernel.getAlarmIntervalMs());
    }
  }

  private async commit(kernel: WorldKernel, nowMs: number): Promise<void> {
    this.save(kernel);
    if (countSpectators(this.ctx) > 0) broadcastToSpectators(this.ctx, this.diffs.build(kernel.viewer(), nowMs));
    this.waiters.notify();
    await this.publish(kernel, nowMs, this.mode === "IDLE_SLEEP");
  }

  private async publish(kernel: WorldKernel, nowMs: number, force: boolean): Promise<void> {
    if (!force && nowMs - this.lastPublishMs < SNAPSHOT_MIN_INTERVAL_MS) return;
    this.lastPublishMs = nowMs;
    await publishWorldSnapshot(this.env.WORLD_BUCKET, buildWorldSnapshot(kernel.viewer()));
  }

  /** The viewer already has the cached snapshot; `since` says which sub-tick it shows. */
  private acceptViewer(kernel: WorldKernel, ws: HibernatableWebSocketLike, since: number): void {
    acceptSpectatorSocket(this.ctx, ws);
    ws.send(JSON.stringify(this.diffs.catchUp(kernel.viewer(), Number.isFinite(since) ? since : -1, this.now())));
  }

  private rpcHost({ kernel, names }: World, nowMs: number): WorldRpcHost {
    return {
      storage: this.ctx.storage,
      kernel,
      nowMs,
      names,
      tiles: this.tiles,
      cover: (cells) => this.ground.cover(() => kernel.state, cells, nowMs),
      wake: () => this.startPacing(kernel, nowMs),
      waitForNews: (unitId, maxWaitMs) => this.waiters.wait(() => kernel.hasUnread(unitId), maxWaitMs),
      commit: () => this.commit(kernel, nowMs),
      publish: () => this.publish(kernel, nowMs, true),
    };
  }

  async fetch(request: Request): Promise<Response> {
    const world = await this.wakeWorld();
    const { kernel } = world;
    const nowMs = this.now();
    await ensureAlarmWatchdog(this.ctx.storage, this.mode, nowMs, kernel.getAlarmIntervalMs());
    const url = new URL(request.url);
    if (request.headers.get("upgrade")?.toLowerCase() === "websocket") {
      return createWebSocketUpgradeResponse((ws) => this.acceptViewer(kernel, ws, Number(url.searchParams.get("since") ?? -1)));
    }
    if (request.method === "GET" && url.pathname === "/status") {
      return jsonResponse({ mode: this.mode, subtick: kernel.state.clock.subtickCount, units: Object.keys(kernel.state.agents).length });
    }
    const host = this.rpcHost(world, nowMs);
    const res =
      (await routeWorldRpc(request, url, host)) ??
      (await readPublicDetail(request, url, kernel.viewer(), (cells) => this.ground.read(kernel.state, cells))) ??
      (await routeWorldDevRpc(request, url, host));
    return res ?? jsonResponse({ error: "not_found" }, 404);
  }
}
