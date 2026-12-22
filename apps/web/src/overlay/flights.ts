/** Pods in flight, touchdowns and the weekly supply pod. */

import { project, type View } from "../camera.js";
import type { LatLon } from "../geo.js";
import { type MapScene, podSpot, unitSpot, worldMinute } from "../scene.js";
import type { TransitView } from "../types.js";
import { type Frame, glow, type Tag } from "./marks.js";

const ARC_STEPS = 48;

function drawArc(frame: Frame, view: View, transit: TransitView, share: number): void {
  const { ctx } = frame;
  for (const [from, to, color, width] of [[0, share, "rgba(251, 146, 60, 0.95)", 2.2], [share, 1, "rgba(254, 215, 170, 0.38)", 1.2]] as const) {
    ctx.setStroke(color, width);
    ctx.setLineDash(from === 0 ? [] : [4, 6]);
    ctx.beginPath();
    let pen = false;
    for (let i = 0; i <= ARC_STEPS; i += 1) {
      const spot = podSpot(transit.from, transit.to, from + ((to - from) * i) / ARC_STEPS);
      const p = project(view, spot, spot.altitudeKm);
      if (!p.visible) { pen = false; continue; }
      if (pen) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y);
      pen = true;
    }
    ctx.stroke();
  }
  ctx.setLineDash([]);
}

export function drawFlights(frame: Frame, view: View, scene: MapScene, tags: Tag[]): void {
  const minute = worldMinute(scene, frame.timeMs);
  for (const unit of scene.world.units) {
    if (!unit.transit) continue;
    const { launchedAtEpochMin: start, landsAtEpochMin: end } = unit.transit;
    drawArc(frame, view, unit.transit, Math.max(0, Math.min(1, (minute - start) / Math.max(1, end - start))));
    const spot = unitSpot(unit, scene, frame.timeMs);
    const p = project(view, spot, spot.altitudeKm);
    if (!p.visible) continue;
    glow(frame.ctx, p.x, p.y, 16, "251, 146, 60", 0.75);
    frame.ctx.setFill("#fff7ed"); frame.ctx.beginPath(); frame.ctx.arc(p.x, p.y, 2.8, 0, Math.PI * 2); frame.ctx.fill();
    tags.push({ x: p.x, y: p.y + 9, altY: p.y - 9, text: `${unit.callsign} · in flight`, accent: "#fb923c", icon: "rocket", priority: 70 });
  }
  drawSupply(frame, view, scene, minute, tags);
}

function drawSupply(frame: Frame, view: View, scene: MapScene, minute: number, tags: Tag[]): void {
  const drop = scene.world.supplyDrop;
  if (!drop) return;
  const p = project(view, drop);
  if (!p.visible) return;
  const hours = Math.ceil((drop.landsAtEpochMin - minute) / 60);
  const pulse = frame.still ? 9 : 7 + ((frame.timeMs / 120) % 12);
  frame.ctx.setStroke("rgba(253, 186, 116, 0.8)", 1.6);
  frame.ctx.beginPath(); frame.ctx.arc(p.x, p.y, pulse, 0, Math.PI * 2); frame.ctx.stroke();
  glow(frame.ctx, p.x, p.y, 12, "253, 186, 116", 0.6);
  tags.push({ x: p.x, y: p.y + 11, altY: p.y - 11, text: hours > 0 ? `Supply pod in ${String(hours)} h` : "Supply pod is down", accent: "#fdba74", icon: "box", priority: 60 });
}

export interface Touchdown extends LatLon {
  readonly startMs: number;
}

export const TOUCHDOWN_MS = 4200;
const FALL = 0.34;

/** A streak from the sky, then a ring of dust running outwards. */
export function drawTouchdowns(frame: Frame, view: View, touchdowns: readonly Touchdown[]): void {
  const { ctx } = frame;
  for (const t of touchdowns) {
    const share = (frame.timeMs - t.startMs) / TOUCHDOWN_MS;
    if (share < 0 || share > 1) continue;
    const ground = project(view, t);
    if (!ground.visible) continue;
    const topKm = Math.min(120, 320 / Math.max(0.05, ground.pxPerKm));
    if (share < FALL && !frame.still) {
      const head = project(view, t, topKm * (1 - share / FALL)); const tail = project(view, t, topKm * Math.min(1, 1.35 - share / FALL));
      ctx.setStroke("rgba(254, 215, 170, 0.9)", 3);
      ctx.beginPath(); ctx.moveTo(tail.x, tail.y); ctx.lineTo(head.x, head.y); ctx.stroke();
      glow(ctx, head.x, head.y, 26, "251, 146, 60", 0.9);
      continue;
    }
    const spread = Math.min(1, (share - FALL) / (1 - FALL));
    const radius = 14 + spread * 120;
    ctx.setStroke(`rgba(226, 196, 156, ${((1 - spread) * 0.8).toFixed(2)})`, 3 * (1 - spread) + 0.5);
    ctx.beginPath(); ctx.ellipse(ground.x, ground.y, radius, radius * Math.max(0.45, view.cosPitch), 0, 0, Math.PI * 2); ctx.stroke();
    glow(ctx, ground.x, ground.y, 60 * (1 - spread) + 12, "251, 146, 60", 0.7 * (1 - spread));
  }
}
