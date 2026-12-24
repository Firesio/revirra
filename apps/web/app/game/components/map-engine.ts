/**
 * Runs the map outside React: decides when to draw, moves the camera and reports taps. While
 * nothing moves it draws a few times a second at most, and not at all in a hidden tab.
 */

import type { GroundSample } from "@revirra/kernel";
import { type Camera, clampCamera, closeUpKm, makeView, panByPixels, type ScreenPoint, type Sight, unproject, type View } from "../camera.js";
import type { Canvas2DSink } from "../canvas-port.js";
import { weatherOver } from "../fronts.js";
import { clamp, type LatLon } from "../geo.js";
import type { InputMode } from "../input.js";
import { isSpeaking } from "../overlay/bubbles.js";
import { HANDOVER_MIN } from "../overlay/links.js";
import { type Frame, spaceUnderHud } from "../overlay/marks.js";
import { TOUCHDOWN_MS, type Touchdown } from "../overlay/flights.js";
import { drawOverlay, hitKey, pickHit, showsPictures } from "../overlay/overlay.js";
import type { HitArea, MapHit } from "../overlay/units.js";
import { fogBanks } from "../overlay/fog.js";
import { frontsNow, type MapScene, worldMinute } from "../scene.js";
import type { GroundView } from "../types.js";
import { canvasSink } from "./canvas-sink.js";
import { CameraRig } from "./camera-rig.js";
import { FogPainter } from "./fog-painter.js";
import { GroundPainter } from "./ground-painter.js";
import { MapInput } from "./map-input.js";

export interface MapEvents {
  readonly onPick: (hit: MapHit | null, at: LatLon | null) => void;
  /** At most a few times a second, for the heading and the ground to load. */
  readonly onCamera: (camera: Camera) => void;
  /** The viewer took the camera in hand. */
  readonly onTouched: () => void;
}

const FAST_FRAME_MS = 32;
const CALM_FRAME_MS = 500;
const REPORT_MS = 180;
/** Frames longer than this while moving mean the screen has too many pixels for the machine. */
const SLOW_MS = 27;

/** Words or goods on their way between two robots, which move even from afar. */
function hasExchange({ world }: MapScene): boolean {
  return world.units.some((u) => (u.latestRadioTo?.length ?? 0) > 0 && isSpeaking(u, world.epochMin)) || (world.deals ?? []).some((d) => world.epochMin - d.epochMin <= HANDOVER_MIN);
}

export class MapEngine {
  readonly rig = new CameraRig();
  private readonly ground: GroundPainter;
  private readonly fog = FogPainter.create();
  private readonly top: Canvas2DSink;
  private readonly topCanvas: HTMLCanvasElement;
  private readonly topCtx: CanvasRenderingContext2D;
  private readonly events: MapEvents;
  private readonly input: MapInput;
  private readonly gone = new AbortController();
  private readonly sizes: ResizeObserver;
  private scene: MapScene;
  private mode: InputMode = "auto";
  private hits: readonly HitArea[] = [];
  private hovered: MapHit | null = null;
  private lastPick: string | null = null;
  private touchdowns: readonly Touchdown[] = [];
  private frameId = 0;
  private restTimer = 0;
  private moved = true;
  private sceneChanged = true;
  private lastFrameMs = 0;
  private lastTopMs = 0;
  private lastReportMs = 0;
  private slowness = 12;
  private grownFrom: MapScene["ground"] | null = null;
  private grown: readonly GroundView[] = [];

  constructor(groundCanvas: HTMLCanvasElement, topCanvas: HTMLCanvasElement, scene: MapScene, events: MapEvents) {
    const ctx = topCanvas.getContext("2d");
    if (!ctx) throw new Error("Canvas is missing");
    this.scene = scene; this.events = events; this.topCanvas = topCanvas; this.topCtx = ctx; this.top = canvasSink(ctx);
    this.ground = new GroundPainter(groundCanvas, () => { this.ground.invalidate(); this.wake(); });
    this.input = new MapInput(topCanvas, {
      rig: this.rig, mode: () => this.mode, reducedMotion: () => this.scene.reducedMotion,
      onTouched: events.onTouched, onMoved: () => { this.moved = true; this.wake(); },
      onTap: (at) => { this.tap(at); }, onDoubleTap: (at) => { this.rig.zoomSoftly(3, at); this.wake(); },
      onHover: (at) => { this.hover(at); },
    });
    this.sizes = new ResizeObserver(() => { this.measure(); });
    this.sizes.observe(topCanvas);
    this.measure();
    document.addEventListener("visibilitychange", () => { this.wake(); }, { signal: this.gone.signal });
  }

  destroy(): void {
    this.gone.abort(); this.input.stop(); this.sizes.disconnect();
    window.cancelAnimationFrame(this.frameId); window.clearTimeout(this.restTimer);
  }

  setScene(scene: MapScene, mode: InputMode): void {
    this.noteTouchdowns(this.scene, scene);
    this.scene = scene; this.mode = mode; this.sceneChanged = true;
    this.wake();
  }

  /** `park` leaves the target that many pixels off the middle, beside an open panel. */
  flyTo(to: Sight, park: ScreenPoint = { x: 0, y: 0 }, instantly = false): void {
    const { width, height } = this.rig;
    const camera = clampCamera({ lat: to.lat, lon: to.lon, distKm: to.distKm ?? closeUpKm(to, width, height) });
    const parked = panByPixels(makeView(camera, width, height), park.x, park.y);
    this.rig.flyTo(parked, performance.now(), instantly || this.scene.reducedMotion);
    this.moved = true;
    this.wake();
  }

  /** The terrain under a point, once its tile is here. */
  terrainAt(at: LatLon): GroundSample | undefined {
    return this.ground.terrainAt(at);
  }

  /** Metres it stands over the land around, once the tiles are here. */
  reliefAt(at: LatLon): number | undefined {
    return this.ground.reliefAt(at);
  }

  zoomBy(ratio: number): void {
    this.rig.zoomSoftly(ratio, { x: this.rig.width / 2, y: this.rig.height / 2 });
    this.wake();
  }

  pan(dx: number, dy: number): void {
    this.rig.pan(dx, dy);
    this.moved = true;
    this.wake();
  }

  private measure(): void {
    this.rig.width = Math.max(1, this.topCanvas.clientWidth); this.rig.height = Math.max(1, this.topCanvas.clientHeight);
    this.moved = true;
    this.wake();
  }

  /** A pod that was in flight and now stands on the ground has just landed. */
  private noteTouchdowns(before: MapScene, after: MapScene): void {
    const flying = new Set(before.world.units.filter((u) => u.transit).map((u) => u.unitId));
    const landed = after.world.units.filter((u) => flying.has(u.unitId) && !u.transit);
    const now = performance.now();
    this.touchdowns = [...this.touchdowns.filter((t) => now - t.startMs < TOUCHDOWN_MS), ...landed.map((u) => ({ lat: u.lat, lon: u.lon, startMs: now }))];
  }

  private tap(at: ScreenPoint): void {
    const { selection } = this.scene;
    const current = selection.kind === "unit" ? selection.unitId : selection.kind === "structure" ? selection.structureId : selection.kind === "ground" ? this.lastPick : null;
    const hit = pickHit(this.hits, at.x, at.y, current);
    this.lastPick = hit ? hitKey(hit) : null;
    this.events.onPick(hit, unproject(this.rig.view(), at.x, at.y));
  }

  private hover(at: ScreenPoint | null): void {
    const next = at ? pickHit(this.hits, at.x, at.y) : null;
    if (JSON.stringify(next) === JSON.stringify(this.hovered)) return;
    this.hovered = next; this.sceneChanged = true;
    this.topCanvas.style.cursor = next ? "pointer" : "";
    this.wake();
  }

  private wake(): void {
    if (this.frameId !== 0 || document.hidden) return;
    window.clearTimeout(this.restTimer);
    this.frameId = window.requestAnimationFrame((t) => { this.frameId = 0; this.frame(t); });
  }

  /** Moving things on screen need a steady picture; otherwise a slow one will do. */
  private restMs(view: View): number {
    if (this.scene.reducedMotion) return CALM_FRAME_MS;
    // Pins seen from afar stand still: only pictures, flights, a pinged marker, the ground a building works on and the air near the ground move.
    const moving = (this.hits.length > 0 && showsPictures(view)) || this.scene.marker !== null || this.scene.reaches.length > 0;
    const alive = moving || this.scene.world.units.some((u) => u.transit) || this.touchdowns.length > 0 || view.camera.distKm < 45 || hasExchange(this.scene);
    return alive ? FAST_FRAME_MS : CALM_FRAME_MS;
  }

  private frame(nowMs: number): void {
    const dt = clamp(nowMs - this.lastFrameMs, 1, 80);
    this.lastFrameMs = nowMs;
    const moving = this.rig.isMoving || this.moved;
    this.rig.step(nowMs, dt);
    this.moved = false;
    if (moving) this.fitScale(dt);
    const view = this.rig.view();
    const again = this.ground.draw({ view, destination: this.rig.destination(), moved: moving }, this.scene, nowMs);
    const restMs = this.restMs(view);
    if (moving || this.sceneChanged || nowMs - this.lastTopMs >= restMs - 4) this.drawTop(view, nowMs, moving);
    this.report(nowMs, moving);
    if (this.rig.isMoving || again) this.wake();
    else this.restTimer = window.setTimeout(() => { this.wake(); }, Math.max(0, restMs - 8));
  }

  /** Fewer pixels for machines that cannot keep up. */
  private fitScale(dtMs: number): void {
    this.slowness = this.slowness * 0.92 + dtMs * 0.08;
    if (this.slowness < SLOW_MS) return;
    this.fog?.lighten();
    this.ground.scale = Math.max(0.6, this.ground.scale * 0.8);
    this.slowness = 14;
  }

  private drawTop(view: View, nowMs: number, moved: boolean): void {
    this.lastTopMs = nowMs; this.sceneChanged = false;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.round(view.width * dpr); const h = Math.round(view.height * dpr);
    if (this.topCanvas.width !== w || this.topCanvas.height !== h) { this.topCanvas.width = w; this.topCanvas.height = h; }
    this.topCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const frame: Frame = { ctx: this.top, width: view.width, height: view.height, timeMs: nowMs, still: this.scene.reducedMotion, textScale: this.scene.textScale, taken: spaceUnderHud(view.width) };
    this.touchdowns = this.touchdowns.filter((t) => nowMs - t.startMs < TOUCHDOWN_MS);
    const vapour = this.fog?.draw(view, fogBanks(frontsNow(this.scene, nowMs)), this.growing(), { epochMin: worldMinute(this.scene, nowMs), nowMs, moved, still: this.scene.reducedMotion }, (at) => this.ground.reliefAt(at)) ?? null;
    this.hits = drawOverlay(frame, view, { scene: this.scene, vapour, hovered: this.hovered, touchdowns: this.touchdowns, weather: weatherOver(this.scene.world.fronts, view.camera) });
  }

  /** Plants thin the vapour; the list is made again only when the ground has changed. */
  private growing(): readonly GroundView[] {
    if (this.grownFrom !== this.scene.ground) { this.grownFrom = this.scene.ground; this.grown = [...this.scene.ground.values()].filter((cell) => cell.biomass > 0.02); }
    return this.grown;
  }

  private report(nowMs: number, moving: boolean): void {
    if (!moving && this.lastReportMs === -1) return;
    if (this.rig.isMoving && nowMs - this.lastReportMs < REPORT_MS) return;
    this.lastReportMs = this.rig.isMoving ? nowMs : -1;
    this.events.onCamera(this.rig.camera);
  }
}
