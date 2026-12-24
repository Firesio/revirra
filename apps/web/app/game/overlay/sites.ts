/** What stands on charted ground: buildings, ruins, wrecks and new growth. */

import { project, type View } from "../camera.js";
import type { Canvas2DSink } from "../canvas-port.js";
import { formatPoi, formatStructure, nodeName } from "../display-format.js";
import { RAD, wrapLon } from "../geo.js";
import { drawIcon, poiIcon, structureIcon } from "../icons.js";
import { type MapScene, openedBuilding } from "../scene.js";
import { getSprite, poiSpriteKey } from "../sprite-atlas.js";
import type { GroundView, PoiKind, StructureView } from "../types.js";
import { buildingColor, buildingHeight, drawBuilding, isNew, plateDepth } from "./buildings.js";
import { BUILDING_PLACES, buildingsInOrder, type CellScale, cellScale, MIDDLE, pictureBox, type Place, RUIN_PLACE, type Thing, WRECK_PLACE } from "./cell-layout.js";
import { cellsLookedAt } from "./deposits.js";
import type { Frame } from "./marks.js";
import type { MapHit, UnitsLayer } from "./units.js";

/** Charted cells near the middle of the view. */
export function cellsInView(view: View, scene: MapScene): GroundView[] {
  const { camera } = view;
  const reachKm = Math.min(900, view.kmPerPx * Math.hypot(view.width, view.height) * 0.9);
  const dLat = reachKm / 111; const dLon = dLat / Math.max(0.1, Math.cos(camera.lat * RAD));
  return [...scene.ground.values()].filter((c) => Math.abs(c.lat - camera.lat) < dLat && Math.abs(wrapLon(c.lon - camera.lon)) < dLon);
}

/** Marks drawn with a ruin are sized for a picture this wide. */
const RUIN_PX = 62;

function drawPicture(ctx: Canvas2DSink, picture: object | null, x: number, y: number, size: number): boolean {
  if (picture) ctx.drawCanvasImage(picture, x - size / 2, y - size * 0.78, size, size);
  return picture !== null;
}

/** What was here before the robots is the background: it blends into the ground until somebody works there or looks at it. */
const RUIN_ALPHA = 0.5;
/** Rare enough that a viewer should find them, and still no match for what robots built. */
const RARE_ALPHA = 0.72;
const RARE: ReadonlySet<PoiKind> = new Set<PoiKind>(["bio_vault", "clean_spring", "black_box", "supply_drop_pod"]);

function drawRuin(ctx: Canvas2DSink, kind: PoiKind, x: number, y: number, size: number, alpha: number): void {
  const key = poiSpriteKey(kind);
  const z = size / RUIN_PX;
  ctx.setAlpha(alpha);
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
export interface Site {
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
export function drawGroundCover(stage: Stage, sites: readonly Site[]): void {
  for (const site of [...sites].sort((a, b) => a.y - b.y)) {
    if (site.cell.living) drawGrowth(stage.frame.ctx, site);
    const pad = site.cell.structures.find((st) => st.template === "landing_pad");
    if (pad) layPad(stage, site, pad);
  }
}

/** Where a robot in its cell stands, so it lands on the pad. */
const PAD_PLACE: Place = { x: 0, y: 0.18 };

/** Whoever stands on the pad lies over it: a press takes them first, and the pad on the next. */
function layPad(stage: Stage, { cell, x, y: cy, scale: { widthPx, buildingPx: size } }: Site, pad: StructureView): void {
  const { frame, layer, scene } = stage;
  const y = cy + PAD_PLACE.y * widthPx; const isHovered = isAt(stage.hovered, pad);
  drawBuilding(frame, pad, { x, y, size, alpha: 1, isHovered, isSelected: isOpen(scene, pad), isWorkedOn: false, epochMin: scene.world.epochMin });
  layer.hits.push({ x, y, r: Math.max(16, size * 0.42), hit: { kind: "structure", h3Index: cell.h3Index, structureId: pad.id } });
  if (isHovered) layer.tags.push({ x, y: y + size * 0.24 + 5, altY: y - size * 0.3, text: formatStructure(pad.template), accent: buildingColor(pad), priority: 88 });
}

const isAt = (hovered: MapHit | null, st: StructureView): boolean => hovered?.kind === "structure" && hovered.structureId === st.id;
const isOpen = (scene: MapScene, st: StructureView): boolean => openedBuilding(scene) === st.id;

interface Stage {
  readonly frame: Frame;
  readonly layer: UnitsLayer;
  readonly hovered: MapHit | null;
  readonly scene: MapScene;
  /** Cells where a robot searches, digs or takes something apart, and those a viewer looks at. */
  readonly awake: ReadonlySet<string>;
}

const WORKS_ON_RUINS: ReadonlySet<string> = new Set(["scavenge", "extract", "dismantle"]);

export function stageOf(frame: Frame, layer: UnitsLayer, scene: MapScene, hovered: MapHit | null): Stage {
  const worked = scene.world.units.flatMap((u) => (WORKS_ON_RUINS.has(u.taskProgress?.tool ?? "") ? [u.h3Index] : []));
  return { frame, layer, scene, hovered, awake: new Set([...worked, ...cellsLookedAt(scene, hovered)]) };
}

function ruinThing({ frame, layer, hovered, awake }: Stage, { cell, x: cx, y: cy, scale }: Site, kind: PoiKind, place: Place): Thing {
  const x = cx + place.x * scale.widthPx; const y = cy + place.y * scale.widthPx; const size = scale.ruinPx;
  const box = pictureBox(x, y, size);
  const isAwake = awake.has(cell.h3Index);
  const share = isAwake ? 1 : RARE.has(kind) ? RARE_ALPHA : RUIN_ALPHA;
  // Speech keeps clear of what matters, and may lie over the background.
  if (isAwake || RARE.has(kind)) layer.pictures.push(box);
  layer.hits.push({ x, y: y - size * 0.24, r: Math.max(16, size * 0.42), hit: { kind: "landmark", h3Index: cell.h3Index } });
  if (hovered?.kind === "landmark" && hovered.h3Index === cell.h3Index) layer.tags.push({ x, y: y + size * 0.21, altY: y - size * 0.79, text: formatPoi(kind), accent: "rgba(226, 212, 188, 0.5)", priority: 60 });
  return { depth: y, box, draw: (alpha) => { drawRuin(frame.ctx, kind, x, y, size, alpha * share); } };
}

/** From this width of a cell on every building carries its name. */
const NAMES_FROM_PX = 300;

/** A site says how far it is, a new building who built it; the others only their name, close by or under the pointer. */
function nameBuilding(stage: Stage, st: StructureView, at: { readonly x: number; readonly y: number; readonly size: number; readonly widthPx: number }, isHovered: boolean): void {
  const { units, epochMin } = stage.scene.world;
  const below = { x: at.x, y: at.y + plateDepth(st.template, at.size) + 5, accent: buildingColor(st) };
  const beside = { ...below, altY: at.y - buildingHeight(st.template, at.size) - 4 };
  const name = formatStructure(st.template);
  if (st.status === "IN_PROGRESS") stage.layer.tags.push({ ...beside, text: `${name} ${String(st.progressPct)}%`, priority: isHovered ? 88 : 72, progress: st.progressPct / 100 });
  else if (isNew(st, epochMin)) stage.layer.tags.push({ ...beside, text: `${nodeName(st.ownerNodeId, units)} built this`, priority: 86, icon: "hammer", tint: "#fde047" });
  else if (isHovered) stage.layer.tags.push({ ...beside, text: st.status === "FAULTED" ? `${name}, broken` : st.isIdle ? `${name}, standing still` : name, priority: 88 });
  else if (at.widthPx >= NAMES_FROM_PX) stage.layer.tags.push({ ...below, text: name, priority: 32 });
}

function buildingThing(stage: Stage, { cell, x: cx, y: cy, scale }: Site, st: StructureView, place: Place): Thing {
  const { frame, layer, hovered, scene } = stage;
  const { world } = scene;
  const x = cx + place.x * scale.widthPx; const y = cy + place.y * scale.widthPx; const size = scale.buildingPx;
  const isHovered = isAt(hovered, st);
  const height = buildingHeight(st.template, size);
  const box = { x: x - size * 0.36, y: y - height, w: size * 0.72, h: height + plateDepth(st.template, size) };
  layer.pictures.push(box);
  layer.hits.push({ x, y: y - height * 0.4, r: Math.max(16, size * 0.42), hit: { kind: "structure", h3Index: cell.h3Index, structureId: st.id } });
  nameBuilding(stage, st, { x, y, size, widthPx: scale.widthPx }, isHovered);
  const isWorkedOn = world.units.some((u) => u.h3Index === cell.h3Index && u.taskProgress?.tool === "build");
  return { depth: y, box, draw: (alpha) => { drawBuilding(frame, st, { x, y, size, alpha, isHovered, isSelected: isOpen(scene, st), isWorkedOn, epochMin: world.epochMin }); } };
}

/** How many buildings there are, where not every one can be shown. */
function countBuildings(layer: UnitsLayer, { x, y, scale }: Site, count: number): void {
  layer.tags.push({ x, y: y + scale.widthPx * 0.08 + 9, altY: y - scale.buildingPx, text: "", accent: "rgba(203, 213, 225, 0.5)", priority: 30, count: { icon: "house", text: String(count) } });
}

function thingsOf(stage: Stage, site: Site, hasRobot: boolean): Thing[] {
  const { cell, scale } = site;
  const buildings = buildingsInOrder(cell.structures, openedBuilding(stage.scene));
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
export function siteThings(stage: Stage, view: View, sites: readonly Site[]): Thing[] {
  const { scene } = stage;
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

/** Nearer than this a building from afar shows by its icon what it is. */
const ICONS_FROM_PX_PER_KM = 5;

/** One building opens its own panel; several share the square, so it opens the ground that lists them. */
function drawFarBuilding({ ctx, taken }: Frame, layer: UnitsLayer, { h3Index, structures }: GroundView, x: number, y: number): void {
  const [first] = structures;
  if (!first) return;
  layer.hits.push({ x, y, r: 15, hit: structures.length > 1 ? { kind: "landmark", h3Index } : { kind: "structure", h3Index, structureId: first.id } });
  const color = buildingColor(first); const half = 9.5;
  ctx.setFill("rgba(10, 14, 19, 0.92)"); ctx.beginPath(); ctx.roundRect(x - half, y - half, half * 2, half * 2, 5); ctx.fill();
  ctx.setStroke(color, 1.8); ctx.stroke();
  drawIcon(ctx, structures.length > 1 ? "house" : structureIcon(first.template), x, y, 12, color);
  taken.push({ x: x - half, y: y - half, w: half * 2, h: half * 2 });
}

/** From afar a building is a square in the colour of its owner; ruins are left to those who come closer. */
export function drawSitesFar(frame: Frame, view: View, scene: MapScene, layer: UnitsLayer, cells: readonly GroundView[], pxPerKm: number): void {
  if (pxPerKm < 1.2) return;
  const { ctx } = frame;
  const withRobot = new Set(scene.world.units.flatMap((u) => (u.transit ? [] : [u.h3Index])));
  for (const cell of cells) {
    const [first] = cell.structures;
    const p = first ? project(view, cell) : null;
    if (!first || !p?.visible) continue;
    // Beside the pin of whoever stands there, not under it.
    const aside = withRobot.has(cell.h3Index) ? 15 : 0;
    if (pxPerKm >= ICONS_FROM_PX_PER_KM) { drawFarBuilding(frame, layer, cell, p.x + aside, p.y - aside); continue; }
    ctx.setFill("rgba(6, 8, 11, 0.9)"); ctx.fillRect(p.x - 3.5, p.y - 3.5, 7, 7);
    ctx.setFill(buildingColor(first)); ctx.fillRect(p.x - 2.2, p.y - 2.2, 4.4, 4.4);
  }
}
