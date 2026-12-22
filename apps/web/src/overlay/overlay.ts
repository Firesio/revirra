/** Everything drawn on top of the ground, in order, and what a tap on it means. */

import { project, type View } from "../camera.js";
import { namesNear } from "../place-names.js";
import type { MapScene } from "../scene.js";
import type { WeatherKind } from "../types.js";
import { drawAir } from "./air.js";
import { drawUnitBubbles, pickUnitBubbles } from "./bubbles.js";
import { drawFlights, drawTouchdowns, type Touchdown } from "./flights.js";
import { drawTags, type Frame, glow } from "./marks.js";
import { drawNames } from "./names.js";
import { drawOutlines } from "./outlines.js";
import { cellsInView, drawSitesClose, drawSitesFar } from "./sites.js";
import { drawUnitsClose, drawUnitsFar, type HitArea, type MapHit, SPRITE_PX_PER_KM, type UnitsLayer } from "./units.js";

export interface OverlayState {
  readonly scene: MapScene;
  readonly hovered: MapHit | null;
  readonly touchdowns: readonly Touchdown[];
  /** Weather over the middle of the view. */
  readonly weather: WeatherKind;
}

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

export function drawOverlay(frame: Frame, view: View, state: OverlayState): HitArea[] {
  const { scene, hovered } = state;
  const { selection } = scene;
  const pxPerKm = 1 / view.kmPerPx;
  const close = pxPerKm >= SPRITE_PX_PER_KM;
  const layer: UnitsLayer = { anchors: new Map(), hits: [], tags: [] };
  const focus = { selectedId: selection.kind === "unit" ? selection.unitId : null, hoveredId: hovered?.kind === "unit" ? hovered.unitId : null };
  frame.ctx.clearRect(0, 0, frame.width, frame.height);
  const cells = view.camera.distKm < 1200 ? cellsInView(view, scene) : [];
  if (pxPerKm > 6) drawOutlines(frame, view, scene);
  if (selection.kind === "ground") drawPlaceRing(frame, view, selection.at, "253, 224, 71", false);
  if (scene.marker) drawPlaceRing(frame, view, scene.marker, "56, 189, 248", true);
  if (close) {
    drawSitesClose(frame, view, scene, cells, hovered?.kind === "structure" ? hovered.structureId : null, layer, pxPerKm);
    drawUnitsClose(frame, view, scene, focus, layer, pxPerKm);
  } else {
    drawSitesFar(frame, view, cells, pxPerKm);
    drawUnitsFar(frame, view, scene, focus, layer);
  }
  drawFlights(frame, view, scene, layer.tags);
  drawTouchdowns(frame, view, state.touchdowns);
  if (view.camera.distKm < AIR_DIST_KM) drawAir(frame, state.weather);
  if (scene.showBubbles) drawUnitBubbles(frame, pickUnitBubbles(scene.world.units, focus.selectedId, scene.world.epochMin, frame.width < 700 ? 1 : 3), layer.anchors);
  drawTags(frame, layer.tags);
  drawNames(frame, view, namesNear(scene.names, view.camera, view.camera.distKm, frame.width < 700 ? 24 : 50));
  return layer.hits;
}

/** The topmost thing under a finger or pointer. */
export function pickHit(hits: readonly HitArea[], x: number, y: number): MapHit | null {
  let best: HitArea | null = null; let bestShare = 1;
  for (const area of hits) {
    const share = Math.hypot(area.x - x, area.y - y) / area.r;
    if (share < bestShare) { best = area; bestShare = share; }
  }
  return best?.hit ?? null;
}
