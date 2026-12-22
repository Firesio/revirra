/** What stands on charted ground: buildings, ruins, wrecks and new growth. */

import { project, type View } from "../camera.js";
import type { Canvas2DSink } from "../canvas-port.js";
import { formatPoi, formatStructure } from "../display-format.js";
import { RAD, wrapLon } from "../geo.js";
import { drawIcon, poiIcon } from "../icons.js";
import type { MapScene } from "../scene.js";
import { getSprite, poiSpriteKey, structureSpriteKey } from "../sprite-atlas.js";
import { drawStructureStageOverlay } from "../structure-stages.js";
import type { GroundView, StructureView } from "../types.js";
import type { Frame } from "./marks.js";
import { slotOffset, type UnitsLayer } from "./units.js";

/** Charted cells near the middle of the view. */
export function cellsInView(view: View, scene: MapScene): GroundView[] {
  const { camera } = view;
  const reachKm = Math.min(900, view.kmPerPx * Math.hypot(view.width, view.height) * 0.9);
  const dLat = reachKm / 111; const dLon = dLat / Math.max(0.1, Math.cos(camera.lat * RAD));
  return [...scene.ground.values()].filter((c) => Math.abs(c.lat - camera.lat) < dLat && Math.abs(wrapLon(c.lon - camera.lon)) < dLon);
}

function drawPad(ctx: Canvas2DSink, x: number, y: number, size: number): void {
  ctx.setFill("rgba(38, 42, 48, 0.92)"); ctx.setStroke("#fdba74", 2);
  ctx.beginPath(); ctx.ellipse(x, y, size * 0.42, size * 0.24, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  ctx.setStroke("rgba(253, 186, 116, 0.7)", 1.4);
  ctx.beginPath(); ctx.ellipse(x, y, size * 0.2, size * 0.11, 0, 0, Math.PI * 2);
  ctx.moveTo(x - size * 0.42, y); ctx.lineTo(x + size * 0.42, y); ctx.stroke();
}

function drawSmokeAndSignal(frame: Frame, st: StructureView, x: number, y: number, z: number): void {
  if (frame.still || st.status !== "OPERATIONAL") return;
  const { ctx, timeMs } = frame;
  if (st.template === "slag_burner") {
    const drift = ((timeMs / 850) % 1) * 18 * z;
    ctx.setFill("rgba(22, 26, 34, 0.5)");
    ctx.beginPath(); ctx.arc(x - 8 * z - drift, y - 28 * z, 8 * z, 0, Math.PI * 2); ctx.arc(x - 18 * z - drift, y - 34 * z, 10 * z, 0, Math.PI * 2); ctx.fill();
  } else if (st.template === "radio_relay" || st.template === "sensor_mast") {
    ctx.setStroke("rgba(45, 212, 191, 0.5)", 1.3 * z);
    ctx.beginPath(); ctx.arc(x, y - 26 * z, (5 + ((timeMs / 85) % 14)) * z, 0, Math.PI * 2); ctx.stroke();
  } else if (st.template === "geothermal_tap") {
    ctx.setFill("rgba(226, 232, 240, 0.42)");
    ctx.beginPath(); ctx.arc(x, y - 24 * z - ((timeMs / 750) % 1) * 12 * z, 6 * z, 0, Math.PI * 2); ctx.fill();
  }
}

const TIER_COLOR = { 2: "#38bdf8", 3: "#f59e0b" } as const;

function drawStructure(frame: Frame, st: StructureView, x: number, y: number, z: number, hovered: boolean): void {
  const { ctx } = frame;
  const size = Math.max(44, Math.min(88, 58 * z)) * (hovered ? 1.08 : 1);
  if (st.tier > 1 || hovered) {
    ctx.setStroke(st.tier === 3 ? TIER_COLOR[3] : st.tier === 2 ? TIER_COLOR[2] : "#4ade80", 2);
    ctx.beginPath(); ctx.ellipse(x, y + z, size * 0.52, size * 0.25, 0, 0, Math.PI * 2); ctx.stroke();
  }
  const key = structureSpriteKey(st.template);
  if (!key) { drawPad(ctx, x, y, size); return; }
  ctx.setFill("rgba(2, 4, 8, 0.48)");
  ctx.beginPath(); ctx.ellipse(x, y + z, size * 0.36, size * 0.16, 0, 0, Math.PI * 2); ctx.fill();
  const picture = getSprite(key);
  if (picture) drawStructureStageOverlay(ctx, st, picture, x, y, z, size, frame.timeMs, frame.still);
  else { ctx.setFill("#475569"); ctx.beginPath(); ctx.roundRect(x - 8 * z, y - 10 * z, 16 * z, 10 * z, 3 * z); ctx.fill(); }
  drawSmokeAndSignal(frame, st, x, y, z);
}

function drawPicture(ctx: Canvas2DSink, picture: object | null, x: number, y: number, size: number): boolean {
  if (picture) ctx.drawCanvasImage(picture, x - size / 2, y - size * 0.78, size, size);
  return picture !== null;
}

function drawPoi(frame: Frame, cell: GroundView, x: number, y: number, z: number, layer: UnitsLayer, named: boolean): void {
  if (!cell.poi) return;
  const { ctx } = frame;
  const key = poiSpriteKey(cell.poi.kind);
  const py = y - 22 * z;
  if (!key || !drawPicture(ctx, getSprite(key), x, py, 62 * z)) {
    ctx.setFill("rgba(8, 10, 14, 0.78)"); ctx.beginPath(); ctx.arc(x, py - 8 * z, 12 * z, 0, Math.PI * 2); ctx.fill();
    drawIcon(ctx, poiIcon(cell.poi.kind), x, py - 8 * z, 15 * z, "#e2d4bc");
  }
  layer.hits.push({ x, y: py - 14 * z, r: 26 * z, hit: { kind: "landmark", h3Index: cell.h3Index } });
  if (named) layer.tags.push({ x, y: py + 13 * z, altY: py - 49 * z, text: formatPoi(cell.poi.kind), accent: "rgba(226, 212, 188, 0.5)", priority: 20 });
}

/** Steady for one cell, different for the next, so nothing stands in rows. */
function chance(id: string, salt: number): number {
  let h = salt * 374761393;
  for (let i = 0; i < id.length; i += 1) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

function drawGrowth(frame: Frame, cell: GroundView, x: number, y: number, z: number): void {
  const picture = getSprite("flora-canopy");
  const count = 1 + Math.floor(chance(cell.h3Index, 1) * 3);
  for (let i = 0; i < count; i += 1) {
    const dx = (chance(cell.h3Index, i * 3 + 2) - 0.5) * 76; const dy = (chance(cell.h3Index, i * 3 + 3) - 0.5) * 56;
    drawPicture(frame.ctx, picture, x + dx * z, y + dy * z, (17 + chance(cell.h3Index, i * 3 + 4) * 15) * z);
  }
}

/** From further off the names of neighbouring ruins would stand on top of each other. */
const NAMED_PX_PER_KM = 45;

export function drawSitesClose(frame: Frame, view: View, scene: MapScene, cells: readonly GroundView[], hoveredId: string | null, layer: UnitsLayer, pxPerKm: number): void {
  const z = Math.max(0.75, Math.min(1.5, pxPerKm / 32));
  const seen = cells.flatMap((cell) => { const p = project(view, cell); return p.visible && p.x > -80 && p.x < frame.width + 80 && p.y > -80 && p.y < frame.height + 120 ? [{ cell, p }] : []; });
  for (const { cell, p } of seen.sort((a, b) => a.p.y - b.p.y)) {
    if (cell.living) drawGrowth(frame, cell, p.x, p.y, z);
    drawPoi(frame, cell, p.x, p.y, z, layer, pxPerKm > NAMED_PX_PER_KM);
    cell.structures.forEach((st, i) => {
      const off = slotOffset(i, cell.structures.length, 52 * z);
      const x = p.x + off.x; const y = p.y + off.y + (cell.structures.length === 1 ? 6 * z : 0);
      drawStructure(frame, st, x, y, z, hoveredId === st.id);
      layer.hits.push({ x, y: y - 18 * z, r: 26 * z, hit: { kind: "structure", h3Index: cell.h3Index, structureId: st.id } });
      if (hoveredId === st.id) layer.tags.push({ x, y: y + 12 * z, altY: y - 42 * z, text: formatStructure(st.template), accent: "#4ade80", priority: 60 });
    });
  }
  for (const wreck of scene.world.wrecks) {
    const p = project(view, wreck);
    if (p.visible) drawPicture(frame.ctx, getSprite("unit-wreck"), p.x + 18 * z, p.y + 10 * z, 48 * z);
  }
}

/** From afar a building is a small square, new growth a green dot. */
export function drawSitesFar(frame: Frame, view: View, cells: readonly GroundView[], pxPerKm: number): void {
  if (pxPerKm < 1.2) return;
  const { ctx } = frame;
  for (const cell of cells) {
    if (cell.structures.length === 0) continue;
    const p = project(view, cell);
    if (!p.visible) continue;
    ctx.setFill("rgba(6, 8, 11, 0.9)"); ctx.fillRect(p.x - 3.5, p.y - 3.5, 7, 7);
    ctx.setFill(cell.territoryColor ?? "#cbd5e1"); ctx.fillRect(p.x - 2.2, p.y - 2.2, 4.4, 4.4);
  }
}
