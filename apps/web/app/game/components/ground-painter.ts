/** Keeps the Earth canvas up to date: tiles, surveyed ground, light and storms. */

import type { GroundSample } from "@revirra/kernel";
import { makeView, type View } from "../camera.js";
import { canvasSink } from "./canvas-sink.js";
import { loadGlobe, TileStore } from "./earth-assets.js";
import { EarthGl, type EarthScene } from "./gl-earth.js";
import { buildHeights, buildSurface, slotOf, type TilePos, tileKey, wantedTiles } from "../earth/tile-atlas.js";
import { stormPatches } from "../fronts.js";
import { distanceKm, type LatLon, smoothstep } from "../geo.js";
import { CHART_DIST_KM, CHART_PX, chartHalfKm, type ChartPlace, isChartStale, paintChart } from "../overlay/chart.js";
import { frontsNow, type MapScene, worldMinute } from "../scene.js";
import { sunInFrame } from "../sun.js";
import type { GroundMap } from "../world-state.js";

/** The small globe in the corner, in page pixels. */
const MINI_PX = 76;
const MINI_RIGHT_PX = 14;
/** Above the map controls, which so never move aside for it. */
const MINI_BOTTOM_PX = 100;
const MINI_FROM_KM = 3500;

export function showsMiniGlobe(distKm: number, width: number): boolean {
  return distKm < MINI_FROM_KM && width > 900;
}

export interface Shot {
  readonly view: View;
  /** Where the camera is heading; the same as `view` when it stands still. */
  readonly destination: View;
  readonly moved: boolean;
}

export class GroundPainter {
  private readonly canvas: HTMLCanvasElement;
  private readonly gl: EarthGl;
  private readonly tiles: TileStore;
  private readonly chartCtx: CanvasRenderingContext2D;
  private readonly wake: () => void;
  /** What each slot was last built from: its tile and the neighbours known then. */
  private readonly built = new Map<number, string>();
  private chart: ChartPlace | null = null;
  private chartGround: GroundMap | null = null;
  private lastDrawMs = 0;
  isReady = false;
  scale = Math.min(1.5, window.devicePixelRatio || 1);

  /** Throws when the browser has no WebGL 2. */
  constructor(canvas: HTMLCanvasElement, wake: () => void) {
    const context = canvas.getContext("webgl2", { antialias: false, alpha: false, depth: false, powerPreference: "low-power" });
    const chart = document.createElement("canvas").getContext("2d");
    if (!context || !chart) throw new Error("WebGL 2 is missing");
    this.canvas = canvas; this.wake = wake; this.chartCtx = chart;
    chart.canvas.width = CHART_PX; chart.canvas.height = CHART_PX;
    this.gl = new EarthGl(context);
    this.tiles = new TileStore(() => { this.wake(); });
    this.gl.setChart(chart.canvas);
    void this.loadGlobe();
  }

  private async loadGlobe(): Promise<void> {
    this.gl.setGlobe(await loadGlobe());
    this.isReady = true;
    this.wake();
  }

  /** Whether waiting tiles or a fade ask for another frame at once. */
  private updateTiles(view: View, destination: View, nowMs: number): boolean {
    const wanted = wantedTiles(view);
    this.tiles.want(wantedTiles(destination));
    let work = 0;
    for (const pos of wanted) {
      const state = this.stateOf(pos);
      if (state === null || this.built.get(slotOf(pos)) === state) continue;
      work += 1;
      if (work === 1) this.buildTile(pos, state, nowMs);
    }
    return work > 1 || this.gl.isFading(nowMs);
  }

  /** `null` while the tile is not here; otherwise it changes when a neighbour arrives. */
  private stateOf(pos: TilePos): string | null {
    if (this.tiles.lookup(pos) === undefined) return null;
    const around = [-1, 0, 1].flatMap((r) => [-1, 0, 1].map((c) => ({ col: (pos.col + c + 72) % 72, row: pos.row + r })));
    return tileKey(pos) + around.map((p) => (this.tiles.lookup(p) === undefined ? "0" : "1")).join("");
  }

  private buildTile(pos: TilePos, state: string, nowMs: number): void {
    const tile = this.tiles.lookup(pos);
    this.gl.setTile(pos, buildSurface(pos, this.tiles.lookup), tile ? buildHeights(pos, tile) : null, nowMs);
    this.built.set(slotOf(pos), state);
  }

  private updateChart(view: View, ground: GroundMap): void {
    if (view.camera.distKm > CHART_DIST_KM || (!isChartStale(this.chart, view.camera) && this.chartGround === ground)) return;
    this.chart = { centre: { lat: view.camera.lat, lon: view.camera.lon }, halfKm: chartHalfKm(view.camera.distKm) };
    this.chartGround = ground;
    paintChart(canvasSink(this.chartCtx), this.chart, ground);
    this.gl.setChart(this.chartCtx.canvas);
  }

  private resize(view: View): void {
    const w = Math.max(1, Math.round(view.width * this.scale)); const h = Math.max(1, Math.round(view.height * this.scale));
    if (this.canvas.width === w && this.canvas.height === h) return;
    this.canvas.width = w; this.canvas.height = h;
  }

  /** How long the picture stays right while nothing moves. */
  private restMs(view: View, scene: MapScene): number {
    if (scene.reducedMotion) return 5000;
    const stormNear = scene.world.fronts.some((f) => distanceKm(f, view.camera) < f.radiusKm + view.camera.distKm);
    return view.camera.distKm > 3000 ? 500 : stormNear ? (view.camera.distKm < 120 ? 62 : 125) : 1000;
  }

  /** Draws when needed; the result says whether to come back on the very next frame. */
  draw({ view, destination, moved }: Shot, scene: MapScene, nowMs: number): boolean {
    if (!this.isReady) return false;
    const busy = this.updateTiles(view, destination, nowMs);
    const groundChanged = this.chartGround !== scene.ground;
    if (!moved && !busy && !groundChanged && nowMs - this.lastDrawMs < this.restMs(view, scene)) return false;
    this.lastDrawMs = nowMs;
    this.updateChart(view, scene.ground);
    this.resize(view);
    const { width: w, height: h } = this.canvas;
    this.gl.draw(view, this.earthScene(view, scene, nowMs), { x: 0, y: 0, w, h });
    if (!scene.hasPanel && showsMiniGlobe(view.camera.distKm, view.width)) this.drawMini(view, scene, nowMs);
    return busy;
  }

  /** Tile arrivals must redraw at once. */
  invalidate(): void {
    this.lastDrawMs = 0;
  }

  private earthScene(view: View, scene: MapScene, nowMs: number): EarthScene {
    const strength = 1 - smoothstep(350, CHART_DIST_KM, view.camera.distKm);
    return {
      sun: sunInFrame(worldMinute(scene, nowMs), view.frame), storms: stormPatches(frontsNow(scene, nowMs), view.camera),
      timeMs: scene.reducedMotion ? 0 : nowMs, nowMs, chart: this.chart && strength > 0 ? { ...this.chart, strength } : null,
    };
  }

  private drawMini(view: View, scene: MapScene, nowMs: number): void {
    const globe = makeView({ lat: view.camera.lat, lon: view.camera.lon, distKm: 16_500 }, MINI_PX, MINI_PX);
    const size = Math.round(MINI_PX * this.scale); const right = Math.round(MINI_RIGHT_PX * this.scale);
    this.gl.draw(globe, this.earthScene(globe, scene, nowMs), { x: this.canvas.width - right - size, y: Math.round(MINI_BOTTOM_PX * this.scale), w: size, h: size, round: true });
  }

  terrainAt(at: LatLon): GroundSample | undefined {
    return this.tiles.sample(at);
  }

  reliefAt(at: LatLon): number | undefined {
    return this.tiles.relief(at);
  }
}
