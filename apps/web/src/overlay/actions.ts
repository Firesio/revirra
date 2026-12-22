/** What a robot is doing right now, shown on the ground beside it. */

import type { Canvas2DSink } from "../canvas-port.js";
import type { UnitView } from "../types.js";
import { taskTool } from "../unit-status-badge.js";
import type { Frame } from "./marks.js";

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** The way ahead, with a ring where the drive ends. */
export function drawRoute(frame: Frame, from: Point, leg: Point, end: Point, z: number): void {
  const { ctx } = frame;
  ctx.setStroke("rgba(45, 212, 191, 0.72)", 2);
  ctx.setLineDash([6, 5]);
  ctx.beginPath(); ctx.moveTo(from.x, from.y); ctx.lineTo(leg.x, leg.y); ctx.lineTo(end.x, end.y); ctx.stroke();
  ctx.setLineDash([]);
  const pulse = (frame.still ? 10 : 8 + ((frame.timeMs / 90) % 8)) * z;
  ctx.setStroke("rgba(45, 212, 191, 0.85)", 1.6);
  ctx.beginPath(); ctx.ellipse(end.x, end.y, pulse, pulse * 0.6, 0, 0, Math.PI * 2); ctx.stroke();
  if (frame.still) return;
  const t = (frame.timeMs / 800) % 1;
  const len = Math.max(1, Math.hypot(leg.x - from.x, leg.y - from.y));
  ctx.setFill("rgba(214, 196, 168, 0.45)");
  ctx.beginPath(); ctx.arc(from.x - ((leg.x - from.x) / len) * 26 * t * z, from.y - ((leg.y - from.y) / len) * 26 * t * z + 3 * z, (3 + 5 * t) * z, 0, Math.PI * 2); ctx.fill();
}

function drawBeamAndSparks(ctx: Canvas2DSink, at: Point, z: number, color: string, sparkColor: string, frame: Frame): void {
  const { x, y } = at;
  ctx.setStroke(color, 2.4 * z * (frame.still ? 1 : 0.75 + 0.25 * Math.sin(frame.timeMs / 75)));
  ctx.beginPath(); ctx.moveTo(x + 9 * z, y - 14 * z); ctx.lineTo(x + 15 * z, y + 3 * z); ctx.stroke();
  if (frame.still) return;
  ctx.setFill(sparkColor);
  for (let i = 0; i < 5; i += 1) {
    const p = (frame.timeMs / 420 + i * 0.21) % 1;
    ctx.fillRect(x + 15 * z + Math.cos(i * 1.4) * p * 14 * z, y + 2 * z - p * 16 * z + p * p * 14 * z, 2.2 * z, 2.2 * z);
  }
}

function drawWeld(ctx: Canvas2DSink, { x, y }: Point, z: number, frame: Frame): void {
  const r = (frame.still ? 16 : 15 + Math.sin(frame.timeMs / 180) * 2) * z;
  ctx.setStroke("rgba(56, 189, 248, 0.78)", 1.6);
  ctx.beginPath(); ctx.ellipse(x + 14 * z, y - 2 * z, r, r * 0.52, 0, 0, Math.PI * 2); ctx.stroke();
  if (frame.still || Math.floor(frame.timeMs / 95) % 2 !== 0) return;
  ctx.setStroke("rgba(186, 230, 253, 0.95)", 2.2 * z);
  ctx.beginPath(); ctx.moveTo(x + 5 * z, y - 16 * z); ctx.lineTo(x + 15 * z, y - 6 * z); ctx.stroke();
  ctx.setFill("#e0f2fe");
  ctx.beginPath(); ctx.arc(x + 15 * z, y - 6 * z, 3.6 * z, 0, Math.PI * 2); ctx.fill();
}

function drawScan(ctx: Canvas2DSink, { x, y }: Point, z: number, frame: Frame): void {
  for (let i = 0; i < (frame.still ? 1 : 2); i += 1) {
    const p = frame.still ? 0.55 : (frame.timeMs / 1400 + i * 0.5) % 1;
    ctx.setStroke(`rgba(45, 212, 191, ${(1 - p).toFixed(2)})`, 2);
    ctx.beginPath(); ctx.ellipse(x, y, (14 + p * 74) * z, (8 + p * 42) * z, 0, 0, Math.PI * 2); ctx.stroke();
  }
}

function drawShelterDome(ctx: Canvas2DSink, { x, y }: Point, z: number): void {
  ctx.setFill("rgba(100, 116, 139, 0.2)"); ctx.setStroke("rgba(245, 158, 11, 0.65)", 1.6);
  ctx.beginPath(); ctx.arc(x, y - 8 * z, 23 * z, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
}

export function drawActionFx(frame: Frame, unit: UnitView, at: Point, z: number): void {
  const { ctx } = frame;
  const tool = taskTool(unit);
  if (unit.visor === "sealed-standby") drawShelterDome(ctx, at, z);
  else if (tool === "extract") drawBeamAndSparks(ctx, at, z, "rgba(251, 191, 36, 0.9)", "#fde047", frame);
  else if (tool === "scavenge" || tool === "dismantle") drawBeamAndSparks(ctx, at, z, "rgba(56, 189, 248, 0.8)", "#bae6fd", frame);
  else if (tool === "build" || tool === "service") drawWeld(ctx, at, z, frame);
  else if (tool === "survey") drawScan(ctx, at, z, frame);
}
