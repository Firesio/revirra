/** What a robot is doing right now, shown cleanly on the ground beside it. */

import type { Canvas2DSink } from "../canvas-port.js";
import type { UnitView } from "../types.js";
import { taskTool } from "../unit-status-badge.js";
import type { Frame } from "./marks.js";

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** A clean dashed route line with a subtle destination dot (no distracting pulsing circles or dust blobs). */
export function drawRoute(frame: Frame, from: Point, leg: Point, end: Point, z: number): void {
  const { ctx } = frame;
  ctx.save();
  ctx.setStroke("rgba(94, 234, 212, 0.58)", 1.6);
  ctx.setLineDash([6, 5]);
  ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.lineTo(leg.x, leg.y); ctx.lineTo(end.x, end.y); ctx.stroke();
  ctx.setLineDash([]);
  ctx.setFill("rgba(94, 234, 212, 0.85)");
  ctx.beginPath(); ctx.arc(end.x, end.y, 2.8 * z, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
}

function drawScan(ctx: Canvas2DSink, { x, y }: Point, z: number, frame: Frame): void {
  for (let i = 0; i < (frame.still ? 1 : 3); i += 1) {
    const p = frame.still ? 0.55 : (frame.timeMs / 1800 + i / 3) % 1;
    const a = (1 - p) * 0.65;
    ctx.setStroke(`rgba(56, 189, 248, ${a.toFixed(2)})`, (1.8 * (1 - p) + 0.7) * Math.max(0.8, z));
    ctx.beginPath(); ctx.ellipse(x, y, (14 + p * 74) * z, (6 + p * 32) * z, 0, 0, Math.PI * 2); ctx.stroke();
  }
}

function drawShelterDome(ctx: Canvas2DSink, { x, y }: Point, z: number): void {
  ctx.setFill("rgba(100, 116, 139, 0.16)"); ctx.setStroke("rgba(245, 158, 11, 0.58)", 1.4);
  ctx.beginPath(); ctx.arc(x, y - 8 * z, 23 * z, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
}

/**
 * Only clean, physically natural overlays are drawn here.
 * Drilling, cargo-lifting, and fabrication motions come directly from the animated 30-frame sprite sheets.
 */
export function drawActionFx(frame: Frame, unit: UnitView, at: Point, z: number): void {
  const { ctx } = frame;
  const tool = taskTool(unit);
  if (unit.visor === "sealed-standby") drawShelterDome(ctx, at, z);
  else if (tool === "survey") drawScan(ctx, at, z, frame);
}
