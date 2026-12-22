/** Robots from afar: coloured pins, gathered where they would touch. */

import { project, type View } from "../camera.js";
import { type MapScene, unitSpot } from "../scene.js";
import type { UnitView } from "../types.js";
import { type Frame, glow } from "./marks.js";
import type { UnitFocus, UnitsLayer } from "./units.js";

const PIN_GATHER_PX = 30;

interface Pin {
  readonly unit: UnitView;
  readonly x: number;
  readonly y: number;
}

function placePins(frame: Frame, view: View, scene: MapScene): Pin[] {
  return scene.world.units.flatMap((unit) => {
    if (unit.transit) return [];
    const p = project(view, unitSpot(unit, scene, frame.timeMs));
    return p.visible && p.x >= 0 && p.x <= frame.width && p.y >= 0 && p.y <= frame.height ? [{ unit, x: p.x, y: p.y }] : [];
  });
}

/** Pins that would touch are drawn as one, with a count. */
export function gatherPins(placed: readonly Pin[]): Pin[][] {
  const groups: Pin[][] = [];
  for (const p of placed) {
    const near = groups.find((g) => g[0] !== undefined && Math.hypot(g[0].x - p.x, g[0].y - p.y) < PIN_GATHER_PX);
    if (near) near.push(p); else groups.push([p]);
  }
  return groups;
}

function drawPin(frame: Frame, group: readonly Pin[], focus: UnitFocus, layer: UnitsLayer): void {
  const { ctx } = frame;
  const lead = group.find((p) => p.unit.unitId === focus.selectedId) ?? group[0];
  if (!lead) return;
  const { x, y, unit } = lead;
  const selected = unit.unitId === focus.selectedId;
  const r = group.length > 1 ? 11 : selected ? 8 : 6.5;
  glow(ctx, x, y, r * 3.2, "94, 234, 212", 0.42);
  ctx.setFill(unit.color); ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.setStroke(selected ? "#fde047" : "rgba(248, 250, 252, 0.95)", selected ? 2.6 : 1.6); ctx.stroke();
  if (group.length > 1) {
    ctx.setFont("bold 12px ui-sans-serif, system-ui, sans-serif"); ctx.setFill("#06080b");
    const text = String(group.length); ctx.fillText(text, x - ctx.measureTextWidth(text) / 2, y + 4.2);
  }
  frame.taken.push({ x: x - r - 2, y: y - r - 2, w: r * 2 + 4, h: r * 2 + 4 });
  layer.anchors.set(unit.unitId, { x, topY: y - r });
  layer.hits.push({ x, y, r: Math.max(20, r + 8), hit: group.length > 1 ? { kind: "cluster", unitIds: group.map((p) => p.unit.unitId) } : { kind: "unit", unitId: unit.unitId } });
  const text = group.length > 1 && !selected ? `${String(group.length)} robots` : unit.callsign;
  layer.tags.push({ x, y: y + r + 6, altY: y - r - 6, text, accent: unit.color, priority: selected ? 100 : 50 });
}

export function drawPins(frame: Frame, view: View, scene: MapScene, focus: UnitFocus, layer: UnitsLayer): void {
  for (const group of gatherPins(placePins(frame, view, scene))) drawPin(frame, group, focus, layer);
}
