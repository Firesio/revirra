/** Short-lived notes and rings that mark a change since the last snapshot. */

import type { Canvas2DSink } from "./canvas-port.js";
import { isRevivedCell } from "./cell-state.js";
import { formatStructure } from "./display-format.js";
import { type IconName, drawIcon } from "./icons.js";
import { axialToWorld, type CameraState, HEX_RADIUS, ISO_Y_SCALE, worldToScreen } from "./renderer-geometry.js";
import { mapFont, MAP_FONT_PX } from "./renderer-labels.js";
import type { SectorBootstrap } from "./types.js";

export interface MapChange {
  readonly q: number;
  readonly r: number;
  readonly icon: IconName;
  readonly text: string;
  readonly color: string;
  /** Land came back to life: gets a wave of light, not just a note. */
  readonly revival?: boolean;
}

/** What differs between two snapshots and deserves a note on the map. */
export function diffForPopups(prev: SectorBootstrap, next: SectorBootstrap): MapChange[] {
  const out: MapChange[] = [];
  const before = new Map(prev.cells.map((c) => [c.h3Index, c]));
  let charted = 0;
  for (const cell of next.cells) {
    const old = before.get(cell.h3Index);
    if (!old || old === cell) continue;
    if (cell.explored && !old.explored) charted += 1;
    if (isRevivedCell(cell) && !isRevivedCell(old)) out.push({ q: cell.q, r: cell.r, icon: "leaf", text: "Living ground", color: "#a3e635", revival: true });
    for (const s of cell.structures) {
      const was = old.structures.find((o) => o.id === s.id);
      if (s.status === "OPERATIONAL" && was?.status !== "OPERATIONAL") out.push({ q: cell.q, r: cell.r, icon: "check", text: `${formatStructure(s.template)} online`, color: "#4ade80" });
    }
  }
  const scout = next.units.find((u) => u.activeTask.startsWith("survey") || u.activeTask.startsWith("navigate")) ?? next.units[0];
  if (charted > 0 && scout) out.push({ q: scout.q, r: scout.r, icon: "map", text: `${String(charted)} new ${charted === 1 ? "cell" : "cells"} charted`, color: "#2dd4bf" });
  for (const unit of next.units) {
    const gained = unit.cargoKg - (prev.units.find((u) => u.unitId === unit.unitId)?.cargoKg ?? unit.cargoKg);
    if (gained >= 5) out.push({ q: unit.q, r: unit.r, icon: "box", text: `+${String(gained)} kg`, color: "#fcd34d" });
  }
  return out;
}

const LIFE_MS = 3600;
const live: { readonly change: MapChange; readonly startMs: number }[] = [];
let lastSeen: SectorBootstrap | null = null;

function drawRevivalWave(ctx: Canvas2DSink, x: number, y: number, zoom: number, age: number): void {
  for (const delay of [0, 0.18, 0.36]) {
    const t = Math.max(0, Math.min(1, (age - delay) / 0.6));
    if (t <= 0 || t >= 1) continue;
    const r = HEX_RADIUS * zoom * (0.4 + t * 1.9);
    ctx.setStroke(`rgba(190, 242, 100, ${(1 - t).toFixed(2)})`, 3.2 * (1 - t) + 0.6);
    ctx.beginPath(); ctx.ellipse(x, y, r, r * ISO_Y_SCALE, 0, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.setFill(`rgba(217, 249, 157, ${(0.9 * (1 - age)).toFixed(2)})`);
  for (let i = 0; i < 12; i += 1) {
    const a = i * 2.4; const reach = HEX_RADIUS * zoom * (0.2 + (i % 4) * 0.2);
    ctx.beginPath(); ctx.arc(x + Math.cos(a) * reach, y + Math.sin(a) * reach * ISO_Y_SCALE - age * (50 + (i % 5) * 14) * zoom, 2.2 * zoom, 0, Math.PI * 2); ctx.fill();
  }
}

function drawNote(ctx: Canvas2DSink, change: MapChange, x: number, y: number, fs: number): void {
  ctx.setFont(mapFont(fs));
  const w = ctx.measureTextWidth(change.text) + fs + 20;
  ctx.setFill("rgba(7, 10, 15, 0.93)");
  ctx.beginPath(); ctx.roundRect(x - w / 2, y - fs / 2 - 5, w, fs + 10, 5); ctx.fill();
  ctx.setStroke(change.color, 1); ctx.stroke();
  drawIcon(ctx, change.icon, x - w / 2 + 7 + fs / 2, y, fs, change.color);
  ctx.setFill(change.color); ctx.fillText(change.text, x - w / 2 + fs + 13, y + fs * 0.35);
}

export function drawChangePopups(
  ctx: Canvas2DSink, state: SectorBootstrap, camera: CameraState, width: number, height: number,
  timeMs: number, reducedMotion: boolean, textScale: number,
): void {
  if (lastSeen !== state) {
    if (lastSeen && lastSeen.cells.length > 0) for (const change of diffForPopups(lastSeen, state)) live.push({ change, startMs: timeMs });
    lastSeen = state;
  }
  for (let i = live.length - 1; i >= 0; i -= 1) {
    const pop = live[i];
    if (!pop || timeMs - pop.startMs > LIFE_MS) { live.splice(i, 1); continue; }
    const age = (timeMs - pop.startMs) / LIFE_MS;
    const w = axialToWorld(pop.change.q, pop.change.r);
    const s = worldToScreen(w.x, w.y, camera, width, height);
    if (pop.change.revival && !reducedMotion) drawRevivalWave(ctx, s.x, s.y - 14 * camera.zoom, camera.zoom, age);
    const stacked = live.slice(0, i).filter((o) => o.change.q === pop.change.q && o.change.r === pop.change.r).length;
    ctx.save?.();
    ctx.setAlpha?.(Math.max(0, 1 - Math.pow(age, 1.8)));
    drawNote(ctx, pop.change, s.x, s.y - 44 * camera.zoom - (reducedMotion ? 16 : age * 34) - stacked * 26, MAP_FONT_PX * textScale);
    ctx.restore?.();
  }
}
