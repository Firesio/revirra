/** What stands on charted ground: buildings, ruins, wrecks and new growth. */

import { project, type View } from "../camera.js";
import type { Canvas2DSink } from "../canvas-port.js";
import { formatPoi, formatStructure } from "../display-format.js";
import { RAD, wrapLon } from "../geo.js";
import { drawIcon, poiIcon } from "../icons.js";
import type { MapScene } from "../scene.js";
import { getAnimSheet, getSprite, poiSpriteKey, structureAnimKey, structureSpriteKey } from "../sprite-atlas.js";
import { drawStructureStageOverlay } from "../structure-stages.js";
import type { GroundView, PoiKind, StructureView } from "../types.js";
import { BUILDING_PLACES, type CellScale, cellScale, MIDDLE, pictureBox, type Place, RUIN_PLACE, type Thing, WRECK_PLACE } from "./cell-layout.js";
import type { Frame } from "./marks.js";
import type { MapHit, UnitsLayer } from "./units.js";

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

const TIER_COLOR = { 2: "#38bdf8", 3: "#f59e0b" } as const;

/** Marks drawn with a building or a ruin are sized for pictures this wide. */
const BUILDING_PX = 58;
const RUIN_PX = 62;

function drawStructureReticle(ctx: Canvas2DSink, x: number, y: number, rx: number, ry: number, timeMs: number, still: boolean, color: string): void {
  const spin = still ? 0 : timeMs * 0.001;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, ry / rx);
  ctx.setRadialGradientFill(0, 0, rx * 0.2, 0, 0, rx * 1.15, [
    { offset: 0, color: `${color}28` },
    { offset: 1, color: `${color}00` },
  ]);
  ctx.beginPath(); ctx.arc(0, 0, rx * 1.15, 0, Math.PI * 2); ctx.fill();
  ctx.save();
  ctx.rotate(spin);
  ctx.setStroke(color, 2.1);
  ctx.setLineDash([18, 12]);
  ctx.beginPath(); ctx.arc(0, 0, rx, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
  ctx.save();
  ctx.rotate(-spin * 1.3);
  ctx.setAlpha(0.72);
  ctx.setStroke(color, 1.4);
  ctx.setLineDash([8, 14]);
  ctx.beginPath(); ctx.arc(0, 0, rx * 0.78, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
  ctx.restore();
}

function drawStructure(frame: Frame, st: StructureView, x: number, y: number, widthPx: number, hovered: boolean): void {
  const { ctx } = frame;
  const z = widthPx / BUILDING_PX; const size = widthPx * (hovered ? 1.06 : 1);
  const key = structureSpriteKey(st.template);
  if (!key) return;
  ctx.setFill(hovered ? "rgba(2, 4, 8, 0.34)" : "rgba(2, 4, 8, 0.48)");
  ctx.beginPath(); ctx.ellipse(x, y + z, size * 0.38, size * 0.17, 0, 0, Math.PI * 2); ctx.fill();
  const ringColor = st.tier === 3 ? TIER_COLOR[3] : st.tier === 2 ? TIER_COLOR[2] : "#34d399";
  if (hovered) drawStructureReticle(ctx, x, y + z, size * 0.54, size * 0.25, frame.timeMs, frame.still, ringColor);
  else if (st.tier > 1) {
    ctx.setStroke(ringColor, 1.8);
    ctx.beginPath(); ctx.ellipse(x, y + z, size * 0.5, size * 0.23, 0, 0, Math.PI * 2); ctx.stroke();
  }
  const picture = getSprite(key);
  const animKey = st.status === "OPERATIONAL" ? structureAnimKey(st.template) : null;
  const sheet = animKey ? getAnimSheet(animKey) : null;
  const lift = hovered ? 4 : 0;
  ctx.save();
  if (hovered) ctx.setShadow(ringColor, 14, 0, 0);
  if (picture || sheet) drawStructureStageOverlay(ctx, st, picture, sheet, x, y - lift, z, size, frame.timeMs, frame.still, hovered ? 1.7 : 1);
  else { ctx.setFill("#475569"); ctx.beginPath(); ctx.roundRect(x - 8 * z, y - 10 * z, 16 * z, 10 * z, 3 * z); ctx.fill(); }
  ctx.restore();
}

function drawPicture(ctx: Canvas2DSink, picture: object | null, x: number, y: number, size: number): boolean {
  if (picture) ctx.drawCanvasImage(picture, x - size / 2, y - size * 0.78, size, size);
  return picture !== null;
}

/** Ruins are the background of a cell and a shade fainter than what works there. */
const RUIN_ALPHA = 0.88;

function drawRuin(ctx: Canvas2DSink, kind: PoiKind, x: number, y: number, size: number, alpha: number): void {
  const key = poiSpriteKey(kind);
  const z = size / RUIN_PX;
  ctx.setAlpha(alpha * RUIN_ALPHA);
  if (!key || !drawPicture(ctx, getSprite(key), x, y, size)) {
    ctx.setFill("rgba(8, 10, 14, 0.78)"); ctx.beginPath(); ctx.arc(x, y - 8 * z, 12 * z, 0, Math.PI * 2); ctx.fill();
    drawIcon(ctx, poiIcon(kind), x, y - 8 * z, 15 * z, "#e2d4bc");
  }
}

/** Steady for one cell, different for the next, so nothing stands in rows. */
function chance(id: string, salt: number): number {
  let h = salt * 374761393;
  for (let i = 0; i < id.length; i += 1) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

function drawGrowth(ctx: Canvas2DSink, { cell, x, y, scale: { widthPx: w } }: Site): void {
  const picture = getSprite("flora-canopy");
  const count = 1 + Math.floor(chance(cell.h3Index, 1) * 3);
  for (let i = 0; i < count; i += 1) {
    const dx = (chance(cell.h3Index, i * 3 + 2) - 0.5) * 0.8; const dy = (chance(cell.h3Index, i * 3 + 3) - 0.5) * 0.45;
    drawPicture(ctx, picture, x + dx * w, y + dy * w, (0.09 + chance(cell.h3Index, i * 3 + 4) * 0.07) * w);
  }
}

/** One charted cell and where its middle is on the screen. */
interface Site {
  readonly cell: GroundView;
  readonly x: number;
  readonly y: number;
  readonly scale: CellScale;
}

export function placeSites(frame: Frame, view: View, cells: readonly GroundView[]): Site[] {
  return cells.flatMap((cell) => {
    const p = project(view, cell);
    const scale = cellScale(cell, p.pxPerKm);
    const edge = scale.widthPx;
    return p.visible && p.x > -edge && p.x < frame.width + edge && p.y > -edge && p.y < frame.height + edge ? [{ cell, x: p.x, y: p.y, scale }] : [];
  });
}

/** What lies flat or grows low: always under the things that stand. */
export function drawGroundCover(frame: Frame, sites: readonly Site[]): void {
  for (const site of [...sites].sort((a, b) => a.y - b.y)) {
    if (site.cell.living) drawGrowth(frame.ctx, site);
    if (site.cell.structures.some((st) => st.template === "landing_pad")) drawPad(frame.ctx, site.x, site.y + PAD_PLACE.y * site.scale.widthPx, site.scale.buildingPx);
  }
}

/** Where a robot in its cell stands, so it lands on the pad. */
const PAD_PLACE: Place = { x: 0, y: 0.18 };

interface Stage {
  readonly frame: Frame;
  readonly layer: UnitsLayer;
  readonly hovered: MapHit | null;
}

function ruinThing({ frame, layer, hovered }: Stage, { cell, x: cx, y: cy, scale }: Site, kind: PoiKind, place: Place): Thing {
  const x = cx + place.x * scale.widthPx; const y = cy + place.y * scale.widthPx; const size = scale.ruinPx;
  const box = pictureBox(x, y, size);
  layer.pictures.push(box);
  layer.hits.push({ x, y: y - size * 0.24, r: Math.max(16, size * 0.42), hit: { kind: "landmark", h3Index: cell.h3Index } });
  if (hovered?.kind === "landmark" && hovered.h3Index === cell.h3Index) layer.tags.push({ x, y: y + size * 0.21, altY: y - size * 0.79, text: formatPoi(kind), accent: "rgba(226, 212, 188, 0.5)", priority: 60 });
  return { depth: y, box, draw: (alpha) => { drawRuin(frame.ctx, kind, x, y, size, alpha); } };
}

function buildingThing({ frame, layer, hovered }: Stage, { cell, x: cx, y: cy, scale }: Site, st: StructureView, place: Place): Thing {
  const x = cx + place.x * scale.widthPx; const y = cy + place.y * scale.widthPx; const size = scale.buildingPx;
  const isHovered = hovered?.kind === "structure" && hovered.structureId === st.id;
  const box = pictureBox(x, y, size);
  layer.pictures.push(box);
  layer.hits.push({ x, y: y - size * 0.31, r: Math.max(16, size * 0.45), hit: { kind: "structure", h3Index: cell.h3Index, structureId: st.id } });
  if (isHovered) layer.tags.push({ x, y: y + size * 0.21, altY: y - size * 0.79, text: formatStructure(st.template), accent: "#4ade80", priority: 60 });
  return { depth: y, box, draw: () => { drawStructure(frame, st, x, y, size, isHovered); } };
}

/** How many buildings there are, where not every one can be shown. */
function countBuildings(layer: UnitsLayer, { x, y, scale }: Site, count: number): void {
  layer.tags.push({ x, y: y + scale.widthPx * 0.08 + 9, altY: y - scale.buildingPx, text: "", accent: "rgba(203, 213, 225, 0.5)", priority: 30, count: { icon: "house", text: String(count) } });
}

function thingsOf(stage: Stage, site: Site, hasRobot: boolean): Thing[] {
  const { cell, scale } = site;
  const buildings = cell.structures.filter((st) => st.template !== "landing_pad");
  if (scale.roomy) {
    if (buildings.length > BUILDING_PLACES.length) countBuildings(stage.layer, site, buildings.length);
    return [
      ...(cell.poi ? [ruinThing(stage, site, cell.poi.kind, RUIN_PLACE)] : []),
      ...BUILDING_PLACES.flatMap((place, i) => { const st = buildings[i]; return st ? [buildingThing(stage, site, st, place)] : []; }),
    ];
  }
  if (hasRobot) return [];
  const first = buildings[0];
  if (buildings.length > 1) countBuildings(stage.layer, site, buildings.length);
  if (first) return [buildingThing(stage, site, first, MIDDLE)];
  return cell.poi ? [ruinThing(stage, site, cell.poi.kind, MIDDLE)] : [];
}

/** Everything that stands on charted ground, and the wrecks. Names and touch areas are noted at once. */
export function siteThings(stage: Stage, view: View, scene: MapScene, sites: readonly Site[]): Thing[] {
  const withRobot = new Set(scene.world.units.flatMap((u) => (u.transit ? [] : [u.h3Index])));
  const wrecks = scene.world.wrecks.flatMap((wreck): Thing[] => {
    const p = project(view, wreck);
    if (!p.visible) return [];
    const { widthPx, wreckPx } = cellScale(wreck, p.pxPerKm);
    const x = p.x + WRECK_PLACE.x * widthPx; const y = p.y + WRECK_PLACE.y * widthPx;
    return [{ depth: y, box: pictureBox(x, y, wreckPx), draw: () => { drawPicture(stage.frame.ctx, getSprite("unit-wreck"), x, y, wreckPx); } }];
  });
  return [...sites.flatMap((site) => thingsOf(stage, site, withRobot.has(site.cell.h3Index))), ...wrecks];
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
