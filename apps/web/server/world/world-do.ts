/**
 * `WorldDO`: the one Durable Object holding the Earth. It runs the 15 s sub-tick loop while
 * somebody is active, sleeps otherwise, and keeps only the ground near chassis and structures
 * in memory. The Worker calls its methods over RPC; `fetch` only opens a viewer's socket.
 */

import { DurableObject } from "cloudflare:workers";
import type { DeployRequest, DevEvent, GroundRegion, HomeView, NodeOverview, StructureDetail, TaleDetail, UnitDetail } from "@revirra/contract";
import type { McpReply, NodeBriefing } from "../mcp/types.ts";
import { jsonResponse } from "../util.ts";
import { armNextAlarm, ensureAlarmWatchdog } from "./alarm-mux.ts";
import { GroundLoader } from "./ground-loader.ts";
import { PlaceNames } from "./place-names.ts";
import { publishWorldSnapshot } from "./snapshots.ts";
import { TelemetryWaiters } from "./telemetry-waiters.ts";
import { TerrainTiles } from "./terrain-tiles.ts";
import { sponsorNodeId, type SignalPayload } from "./sponsor-actions.ts";
import { projectGround } from "./web-ground.ts";
import { detailStructure } from "./web-structure.ts";
import { detailUnit } from "./web-units.ts";
import { projectHome } from "./web-home.ts";
import { detailTale } from "./web-stories.ts";
import { WorldDiffFeed, buildWorldSnapshot } from "./web-world.ts";
import { advanceWorld, changePacing, raiseWorldEvent } from "./world-dev.ts";
import { WorldKernel } from "./world-kernel.ts";
import * as orders from "./world-orders.ts";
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

interface OpenWorld extends World {
  readonly nowMs: number;
}

/** There is one Earth, so there is one Durable Object. */
export function earthOf(env: Env): DurableObjectStub<WorldDO> {
  return env.WORLD_DO.getByName("earth");
}

export class WorldDO extends DurableObject<Env> {
  private readonly now: () => number;
  private readonly store: WorldStore;
  private readonly tiles: TerrainTiles;
  private readonly ground: GroundLoader;
  private readonly waiters = new TelemetryWaiters();
  private readonly diffs = new WorldDiffFeed();
  private world: World | null = null;
  private mode: WorldMode = "UNINITIALIZED";
  private lastPublishMs = 0;

  constructor(ctx: DurableObjectState, env: Env, now: () => number = () => Date.now()) {
    super(ctx, env);
    this.now = now;
    this.store = new WorldStore(ctx.storage);
    void ctx.blockConcurrencyWhile(() => this.store.migrate());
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
  private acceptViewer(kernel: WorldKernel, ws: WebSocket, since: number): void {
    acceptSpectatorSocket(this.ctx, ws);
    ws.send(JSON.stringify(this.diffs.catchUp(kernel.viewer(), Number.isFinite(since) ? since : -1, this.now())));
  }

  /** Every call starts here: the world is in memory and, if it is running, its alarm is armed. */
  private async open(): Promise<OpenWorld> {
    const world = await this.wakeWorld();
    const nowMs = this.now();
    await ensureAlarmWatchdog(this.ctx.storage, this.mode, nowMs, world.kernel.getAlarmIntervalMs());
    return { ...world, nowMs };
  }

  private async host(): Promise<orders.WorldHost> {
    const { kernel, names, nowMs } = await this.open();
    return {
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
    if (request.headers.get("upgrade")?.toLowerCase() !== "websocket") return jsonResponse({ error: "not_found" }, 404);
    const { kernel } = await this.open();
    const since = Number(new URL(request.url).searchParams.get("since") ?? -1);
    return createWebSocketUpgradeResponse((ws) => this.acceptViewer(kernel, ws, since));
  }

  /** Also how the first visitor starts the world, which publishes the snapshot. */
  async status(): Promise<{ mode: WorldMode; subtick: number; units: number }> {
    const { kernel } = await this.open();
    return { mode: this.mode, subtick: kernel.state.clock.subtickCount, units: Object.keys(kernel.state.agents).length };
  }

  async deploy(sponsorId: string, request: DeployRequest): Promise<orders.DeployOrder> {
    return orders.deployChassis(await this.host(), sponsorId, request);
  }

  async signal(kind: "directive" | "ping", sponsorId: string, payload: SignalPayload): Promise<orders.OrderOutcome> {
    return orders.signalChassis(await this.host(), kind, sponsorId, payload);
  }

  /** The web console's view of its own node; it is no sign of life from an agent. */
  async sponsorNode(sponsorId: string): Promise<NodeOverview> {
    const { kernel } = await this.open();
    return kernel.nodeOverview(sponsorNodeId(sponsorId));
  }

  /** What the owner finds on coming back; `since` is the world minute of their last visit. */
  async sponsorHome(sponsorId: string, since: number | undefined): Promise<HomeView> {
    const { kernel } = await this.open();
    const nodeId = sponsorNodeId(sponsorId);
    return projectHome(kernel.state, nodeId, kernel.homeOf(nodeId), since);
  }

  async node(sponsorId: string): Promise<NodeBriefing> {
    return orders.readRoster(await this.host(), sponsorId);
  }

  async execute(sponsorId: string, command: orders.HardwareCommand): Promise<McpReply> {
    return orders.executeCommand(await this.host(), sponsorId, command);
  }

  async awaitTelemetry(sponsorId: string, unitId: string | undefined, maxWaitS: number): Promise<McpReply> {
    return orders.awaitNews(await this.host(), sponsorId, unitId, maxWaitS);
  }

  async groundRegion(region: string): Promise<GroundRegion> {
    const { kernel } = await this.open();
    const cells = [...kernel.chartedIn(region)];
    return { region, ground: projectGround(kernel.state, await this.ground.read(kernel.state, cells)) };
  }

  async unitDetail(unitId: string): Promise<UnitDetail | null> {
    const { kernel } = await this.open();
    const unit = kernel.state.agents[unitId];
    return unit ? detailUnit(unit, kernel.viewer()) : null;
  }

  async structureDetail(structureId: string): Promise<StructureDetail | null> {
    const { kernel } = await this.open();
    const structure = kernel.state.structures[structureId];
    return structure ? detailStructure(structure, kernel.viewer()) : null;
  }

  async taleDetail(id: string): Promise<TaleDetail | null> {
    const { kernel } = await this.open();
    return detailTale(id, kernel.viewer());
  }

  async devAdvance(count: number) {
    return advanceWorld(await this.host(), count);
  }

  async devEvent(event: DevEvent) {
    return raiseWorldEvent(await this.host(), event);
  }

  async devPacing(mode: string) {
    return changePacing(await this.host(), this.ctx.storage, mode);
  }

  async devInspect() {
    const { kernel } = await this.open();
    return { ...kernel.observerSnapshot(), devPacing: kernel.getDevPacing(), alarmIntervalMs: kernel.getAlarmIntervalMs() };
  }
}
