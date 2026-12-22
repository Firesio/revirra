/** What stands on charted ground: canopy, landmarks, caches and structures. Drawn over the fog, never under it. */

import type { Canvas2DSink } from "./canvas-port.js";
import { isRevivedCell } from "./cell-state.js";
import { formatPoi, formatStructure } from "./display-format.js";
import { POI_OFFSET, STRUCT_SLOT_OFFSETS } from "./hover-pick.js";
import { type IconName, drawIcon, poiIcon, structureIcon } from "./icons.js";
import type { FloatingLabelItem } from "./renderer-labels.js";
import { drawStructureIcon } from "./renderer-structures.js";
import { getSprite, poiSpriteKey } from "./sprite-atlas.js";
import type { HexPoi, MapHexCell, PoiKind, StructureView } from "./types.js";

export interface SiteView {
  readonly zoom: number;
  readonly timeMs: number;
  readonly reducedMotion: boolean;
  /** Names appear for the selected cell and for alerts; everything else keeps its icon. */
  readonly selected: boolean;
  readonly hoveredPoi: boolean;
  readonly hoveredStructureId: string | null;
  readonly labels: FloatingLabelItem[];
}

const LABEL_BG = "rgba(7, 11, 17, 0.94)";

export function structureTone(st: StructureView): string {
  return st.status === "OPERATIONAL" ? "#4ade80" : st.status === "IN_PROGRESS" ? "#fbbf24" : "#f87171";
}

/** Working structures show what they are; the others show what is going on with them. */
export function structureMark(st: StructureView): IconName {
  return st.status === "FAULTED" ? "alert" : st.status === "IN_PROGRESS" ? "hammer" : structureIcon(st.template);
}

/** Closer than this every site carries its mark. Further out only the ones worth a look do. */
const ALL_MARKS_ZOOM = 1.1;

const POI_TONE: Readonly<Record<PoiKind, string>> = {
  bio_vault: "#2dd4bf", geothermal_vent: "#e2e8f0", clean_spring: "#38bdf8", tech_ruin: "#a78bfa", urban_ruin: "#fcd34d",
  refinery_slag: "#fb923c", fordable_ruin: "#cbd5e1", black_box: "#f59e0b", alkaline_ridge: "#c8c9b8", debris_crater: "#f59e0b",
};

export function isStripped(poi: HexPoi): boolean {
  return poi.kind === "bio_vault" && poi.intactCryoCore === false;
}

export function poiTone(poi: HexPoi): string {
  return isStripped(poi) ? "#f87171" : POI_TONE[poi.kind];
}

export function drawIconChip(ctx: Canvas2DSink, x: number, y: number, r: number, icon: IconName, color: string): void {
  ctx.setFill("rgba(6, 10, 16, 0.9)");
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.setStroke(color, 1.4); ctx.stroke();
  drawIcon(ctx, icon, x, y, r * 1.3, color);
}

function chipRadius(zoom: number): number {
  return Math.max(9.5, Math.min(13, 10 * zoom));
}

function drawCanopyAndFauna(ctx: Canvas2DSink, cx: number, cy: number, mature: boolean, v: SiteView): void {
  const z = v.zoom;
  const img = getSprite("flora-canopy");
  if (ctx.setRadialGradientFill) {
    const glow = (v.reducedMotion ? 44 : 44 + Math.sin(v.timeMs / 1100) * 4) * z;
    ctx.setRadialGradientFill(cx, cy, 4, cx, cy, glow, [{ offset: 0, color: "rgba(190, 242, 100, 0.3)" }, { offset: 1, color: "rgba(190, 242, 100, 0)" }]);
    ctx.beginPath(); ctx.ellipse(cx, cy, glow, glow * 0.58, 0, 0, Math.PI * 2); ctx.fill();
  }
  const sz = 52 * z;
  if (img && ctx.drawCanvasImage) ctx.drawCanvasImage(img, cx - sz / 2, cy - sz * 0.72, sz, sz);
  else { ctx.setFill("#10b981"); ctx.beginPath(); ctx.arc(cx, cy - 6 * z, 9 * z, 0, Math.PI * 2); ctx.fill(); }
  ctx.setFill("#fef08a");
  for (let i = 0; i < (mature ? 5 : 2); i += 1) {
    const phase = (v.reducedMotion ? 0 : v.timeMs / 900) + i * 1.9;
    ctx.beginPath(); ctx.arc(cx + Math.cos(phase) * (12 + i * 5) * z, cy - 14 * z + Math.sin(phase * 1.4) * 8 * z, 1.7 * z, 0, Math.PI * 2); ctx.fill();
  }
}

function drawBareLandmark(ctx: Canvas2DSink, kind: PoiKind, px: number, py: number, z: number, v: SiteView): void {
  const t = v.reducedMotion ? 0 : v.timeMs;
  if (kind === "geothermal_vent") {
    ctx.setFill("rgba(226, 232, 240, 0.5)");
    ctx.beginPath(); ctx.arc(px, py - 6 * z - ((t / 650) % 1) * 10 * z, 6 * z, 0, Math.PI * 2); ctx.fill();
  } else if (kind === "black_box") {
    ctx.setStroke("#f59e0b", 1.4 * z); ctx.beginPath(); ctx.arc(px, py - 2 * z, (3 + ((t / 160) % 7)) * z, 0, Math.PI * 2); ctx.stroke();
    ctx.setFill("#f97316"); ctx.fillRect(px - 3 * z, py - 4 * z, 6 * z, 5 * z);
  } else {
    ctx.setFill(kind === "debris_crater" ? "rgba(15, 20, 28, 0.65)" : POI_TONE[kind]);
    ctx.beginPath(); ctx.ellipse(px, py, 10 * z, 5 * z, 0, 0, Math.PI * 2); ctx.fill();
    ctx.setStroke("rgba(255, 255, 255, 0.4)", 1.2 * z); ctx.stroke();
  }
}

function drawScanFrame(ctx: Canvas2DSink, px: number, py: number, sz: number, color: string, v: SiteView): void {
  const hw = sz * 0.5; const top = py - sz * 0.76; const bot = py + sz * 0.2; const arm = Math.max(7, sz * 0.17);
  ctx.setStroke(color, 2);
  ctx.beginPath();
  for (const [x, y, dx, dy] of [[px - hw, top, arm, arm], [px + hw, top, -arm, arm], [px - hw, bot, arm, -arm], [px + hw, bot, -arm, -arm]] as const) {
    ctx.moveTo(x, y + dy); ctx.lineTo(x, y); ctx.lineTo(x + dx, y);
  }
  ctx.stroke();
  const sy = top + (bot - top) * (v.reducedMotion ? 0.5 : (Math.sin(v.timeMs / 420) + 1) / 2);
  ctx.setStroke(color, 1.6);
  ctx.beginPath(); ctx.moveTo(px - hw + 3, sy); ctx.lineTo(px + hw - 3, sy); ctx.stroke();
}

function drawVaultGlow(ctx: Canvas2DSink, px: number, py: number, v: SiteView): void {
  const pulse = (v.reducedMotion ? 26 : 24 + Math.sin(v.timeMs / 500) * 4) * v.zoom;
  ctx.setRadialGradientFill?.(px, py, 2, px, py, pulse, [{ offset: 0, color: "rgba(45, 212, 191, 0.45)" }, { offset: 1, color: "rgba(45, 212, 191, 0)" }]);
  ctx.beginPath(); ctx.arc(px, py, pulse, 0, Math.PI * 2); ctx.fill();
}

function drawLandmark(ctx: Canvas2DSink, poi: HexPoi, cx: number, cy: number, v: SiteView): void {
  const z = v.zoom;
  const px = cx + POI_OFFSET[0] * z; const py = cy + POI_OFFSET[1] * z;
  const key = poiSpriteKey(poi.kind);
  const img = key ? getSprite(key) : null;
  const base = poi.kind === "fordable_ruin" ? Math.max(54, Math.min(104, 72 * z)) : Math.max(48, Math.min(92, 62 * z));
  const sz = v.hoveredPoi ? base * 1.07 : base;
  const tone = poiTone(poi);
  if (poi.kind === "bio_vault" && !isStripped(poi) && ctx.setRadialGradientFill) drawVaultGlow(ctx, px, py - 6 * z, v);
  if (img && ctx.drawCanvasImage) {
    ctx.setFill("rgba(2, 4, 8, 0.5)");
    ctx.beginPath(); ctx.ellipse(px, py + 2 * z, sz * 0.34, sz * 0.16, 0, 0, Math.PI * 2); ctx.fill();
    ctx.drawCanvasImage(img, px - sz / 2, py - sz * 0.72, sz, sz);
  } else drawBareLandmark(ctx, poi.kind, px, py, z, v);
  if (v.hoveredPoi) drawScanFrame(ctx, px, py, sz, tone, v);
  if (poi.kind === "bio_vault" || v.selected || v.hoveredPoi || z >= ALL_MARKS_ZOOM) {
    drawIconChip(ctx, px - sz * 0.36, py + 2, chipRadius(z), isStripped(poi) ? "alert" : poiIcon(poi.kind), tone);
  }
  if (v.selected && !v.hoveredPoi) {
    const text = isStripped(poi) ? "Bio-Vault stripped" : formatPoi(poi.kind);
    v.labels.push({ x: px, y: py - sz * 0.74 - 12, text, icon: poiIcon(poi.kind), accent: tone, bg: LABEL_BG, textColor: tone, priority: 80 });
  }
}

function drawStructures(ctx: Canvas2DSink, cell: MapHexCell, cx: number, cy: number, v: SiteView): void {
  const z = v.zoom;
  for (let i = 0; i < cell.structures.length; i += 1) {
    const st = cell.structures[i]; if (!st) continue;
    const slot = STRUCT_SLOT_OFFSETS[i % STRUCT_SLOT_OFFSETS.length] ?? [32, -14];
    const sx = cx + slot[0] * z; const sy = cy + slot[1] * z;
    const hovered = st.id === v.hoveredStructureId;
    const sz = Math.max(46, Math.min(88, 60 * z));
    const tone = structureTone(st);
    drawStructureIcon(ctx, st, sx, sy, z, v.timeMs, v.reducedMotion, hovered);
    if (st.status !== "OPERATIONAL" || v.selected || hovered || z >= ALL_MARKS_ZOOM) drawIconChip(ctx, sx + sz * 0.38, sy + 2, chipRadius(z), structureMark(st), tone);
    if (hovered || !v.selected) continue;
    const text = st.status === "FAULTED" ? `${formatStructure(st.template)} faulted` : formatStructure(st.template);
    v.labels.push({ x: sx, y: sy - sz * 0.8 - 12, text, icon: structureIcon(st.template), accent: tone, bg: LABEL_BG, textColor: tone, priority: 80 });
  }
}

export function drawSites(ctx: Canvas2DSink, cell: MapHexCell, cx: number, topY: number, v: SiteView): void {
  const z = v.zoom;
  if (isRevivedCell(cell)) drawCanopyAndFauna(ctx, cx, topY, cell.clusterMature === true, v);
  if (cell.poi) drawLandmark(ctx, cell.poi, cx, topY, v);
  if (cell.groundItems && Object.keys(cell.groundItems).length > 0) {
    ctx.setFill("#d97706"); ctx.fillRect(cx - 16 * z, topY - 2 * z, 7 * z, 5 * z);
    ctx.setStroke("#fef3c7", 1 * z); ctx.strokeRect(cx - 16 * z, topY - 2 * z, 7 * z, 5 * z);
  }
  drawStructures(ctx, cell, cx, topY, v);
}
