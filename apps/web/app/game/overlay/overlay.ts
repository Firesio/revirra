/** Everything drawn on top of the ground, in order, and what a tap on it means. */

import { project, type View } from "../camera.js";
import { namesNear } from "../place-names.js";
import { frontsNow, type MapScene } from "../scene.js";
import type { GroundView, WeatherKind } from "../types.js";
import { drawAir } from "./air.js";
import { drawUnitBubbles, pickUnitBubbles } from "./bubbles.js";
import { cellScale, drawThings, PICTURES_FROM_PX } from "./cell-layout.js";
import { drawDealCards } from "./deal-cards.js";
import { drawDeposits } from "./deposits.js";
import { drawFlags, drawFlagsFar } from "./flags.js";
import { drawFogs, drawVapour } from "./fog.js";
import { drawFlights, drawTouchdowns, type Touchdown } from "./flights.js";
import { drawHandovers, drawTalks } from "./links.js";
import { drawTags, type Frame, glow } from "./marks.js";
import { drawNames } from "./names.js";
import { drawOutlines } from "./outlines.js";
import { drawPins } from "./pins.js";
import { drawReaches } from "./reach.js";
import { cellsInView, drawGroundCover, drawSitesFar, placeSites, siteThings, stageOf } from "./sites.js";
import { drawSmoke } from "./smoke.js";
import { drawRoutes, type HitArea, type MapHit, placeRobots, robotThings, type UnitFocus, type UnitsLayer } from "./units.js";
import { drawWires } from "./wires.js";

export interface OverlayState {
  readonly scene: MapScene;
  readonly hovered: MapHit | null;
  readonly touchdowns: readonly Touchdown[];
  /** Weather over the middle of the view. */
  readonly weather: WeatherKind;
  /** The painted banks of fog, as large as the page; null when none is in view. */
  readonly vapour: unknown;
}

/** How much of the bank hangs in front of what stands in it. */
const VAPOUR_OVER = 0.5;

/** Closer than this the air itself shows. */
const AIR_DIST_KM = 45;

function drawPlaceRing(frame: Frame, view: View, at: { readonly lat: number; readonly lon: number }, rgb: string, ping: boolean): void {
  const p = project(view, at);
  if (!p.visible) return;
  const { ctx } = frame;
  const r = Math.max(12, 1.2 * p.pxPerKm);
  ctx.setStroke(`rgba(${rgb}, 0.95)`, 2.4);
  ctx.beginPath(); ctx.ellipse(p.x, p.y, r, r * Math.max(0.5, view.cosPitch), 0, 0, Math.PI * 2); ctx.stroke();
  if (!ping) return;
  glow(ctx, p.x, p.y, r * 1.6, rgb, 0.4);
  const wave = frame.still ? 1.3 : 1 + ((frame.timeMs / 900) % 1);
  ctx.setStroke(`rgba(${rgb}, ${(frame.still ? 0.6 : 2 - wave).toFixed(2)})`, 1.6);
  ctx.beginPath(); ctx.ellipse(p.x, p.y, r * wave, r * wave * Math.max(0.5, view.cosPitch), 0, 0, Math.PI * 2); ctx.stroke();
}

/** Close by, everything on the ground is drawn in one order, from back to front. */
function drawClose(frame: Frame, view: View, state: OverlayState, focus: UnitFocus, layer: UnitsLayer, cells: readonly GroundView[]): void {
  const { scene, hovered } = state;
  const sites = placeSites(frame, view, cells);
  const robots = placeRobots(frame, view, scene, focus.selectedId);
  const stage = stageOf(frame, layer, scene, hovered);
  drawGroundCover(stage, sites);
  drawRoutes(frame, view, robots);
  drawThings(frame.ctx, [...siteThings(stage, view, sites), ...robotThings(frame, scene, robots, focus, layer)]);
  drawDeposits(frame, scene, sites, hovered);
  if (scene.showFlags) drawFlags(frame, layer, sites, hovered, scene.world.epochMin);
}

/** Close enough that robots and buildings are pictures, which move, and not pins, which do not. */
export function showsPictures(view: View): boolean {
  return cellScale(view.camera, 1 / view.kmPerPx).widthPx >= PICTURES_FROM_PX;
}

export function drawOverlay(frame: Frame, view: View, state: OverlayState): HitArea[] {
  const { scene, hovered } = state;
  const { selection } = scene;
  const pxPerKm = 1 / view.kmPerPx;
  const close = showsPictures(view);
  const layer: UnitsLayer = { anchors: new Map(), hits: [], tags: [], pictures: [] };
  const focus = { selectedId: selection.kind === "unit" ? selection.unitId : null, hoveredId: hovered?.kind === "unit" ? hovered.unitId : null };
  frame.ctx.clearRect(0, 0, frame.width, frame.height);
  const cells = view.camera.distKm < 1200 ? cellsInView(view, scene) : [];
  if (pxPerKm > 6) drawOutlines(frame, view, scene);
  if (selection.kind === "ground") drawPlaceRing(frame, view, selection.at, "253, 224, 71", false);
  if (selection.kind === "structure" && !close) drawPlaceRing(frame, view, selection.at, "253, 224, 71", false);
  drawReaches(frame, view, scene);
  if (scene.marker) drawPlaceRing(frame, view, scene.marker, "56, 189, 248", true);
  drawVapour(frame, state.vapour, 1);
  if (close) {
    drawClose(frame, view, state, focus, layer, cells);
  } else {
    drawSitesFar(frame, view, scene, layer, cells, pxPerKm);
    if (scene.showFlags) drawFlagsFar(frame, view, layer, cells, hovered, pxPerKm, scene.world.epochMin);
    drawPins(frame, view, scene, focus, layer);
  }
  if (pxPerKm > 5) drawWires(frame, view, scene, close);
  if (pxPerKm > 5) drawSmoke(frame, view, scene, cells, close);
  drawVapour(frame, state.vapour, VAPOUR_OVER);
  drawFogs(frame, view, frontsNow(scene, frame.timeMs), layer.tags);
  drawTalks(frame, view, scene, layer.anchors);
  const cards = drawHandovers(frame, view, scene, layer.anchors);
  drawFlights(frame, view, scene, layer.tags);
  drawTouchdowns(frame, view, state.touchdowns);
  if (view.camera.distKm < AIR_DIST_KM) drawAir(frame, state.weather);
  drawDealCards(frame, cards);
  if (scene.showBubbles) drawUnitBubbles(frame, pickUnitBubbles(scene.world.units, focus.selectedId, scene.world.epochMin, frame.width < 700 ? 1 : 3), scene.world.units, layer.anchors, layer.pictures);
  drawTags(frame, layer.tags);
  frame.taken.push(...layer.pictures);
  drawNames(frame, view, namesNear(scene.names, view.camera, view.camera.distKm, frame.width < 700 ? 24 : 50));
  return layer.hits;
}

/** What a press leads to. A building opens its own panel; the ruin and the flags of a cell open that of the ground. */
export function hitKey(hit: MapHit): string {
  return hit.kind === "unit" ? hit.unitId : hit.kind === "cluster" ? hit.unitIds.join() : hit.kind === "structure" ? hit.structureId : hit.h3Index;
}

/** What lies under a finger or pointer, the nearest first. Pressing again goes on to the next. */
export function pickHit(hits: readonly HitArea[], x: number, y: number, current: string | null = null): MapHit | null {
  const under = hits
    .map((area) => ({ hit: area.hit, share: Math.hypot(area.x - x, area.y - y) / area.r }))
    .filter((h) => h.share < 1)
    .sort((a, b) => a.share - b.share)
    .filter((h, i, all) => all.findIndex((o) => hitKey(o.hit) === hitKey(h.hit)) === i);
  const at = under.findIndex((h) => hitKey(h.hit) === current);
  return under[(at + 1) % Math.max(1, under.length)]?.hit ?? null;
}
