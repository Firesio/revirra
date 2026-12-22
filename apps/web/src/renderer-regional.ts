/** The sector view: who is where, who needs help, who holds what. Marks instead of pictures, names only where there is room. */

import type { Canvas2DSink } from "./canvas-port.js";
import type { HoverTarget } from "./hover-pick.js";
import { formatPoi, formatStructure } from "./display-format.js";
import { drawIcon, poiIcon } from "./icons.js";
import { drawRegionalFogOverlay } from "./renderer-fog.js";
import { axialToWorld, type CameraState, HEX_RADIUS, worldToScreen } from "./renderer-geometry.js";
import { drawOuterHorizonFog, drawOuterHorizonHexes } from "./renderer-horizon.js";
import { drawResolvedLabels, type FloatingLabelItem, mapFont, type ScreenBox } from "./renderer-labels.js";
import { drawIconChip, isStripped, poiTone, structureTone, structureMark } from "./renderer-sites.js";
import { fillTexturedCell, hexPalette, hexTop, tracePoly } from "./renderer-terrain.js";
import { drawTerritoryOverlay } from "./renderer-territory.js";
import { getSprite, unitSpriteKey } from "./sprite-atlas.js";
import type { MapHexCell, SectorBootstrap, StructureView } from "./types.js";
import { type UnitCluster, clusterUnits } from "./unit-clusters.js";
import { drawOverheadStatusEmblem, resolveUnitStatus } from "./unit-status-badge.js";
import { nameLimit, pinRadius, SITE_DOT_R, siteRadius } from "./view-scale.js";

const LABEL_BG = "rgba(7, 11, 17, 0.92)";

export interface RegionalOptions {
  readonly timeMs: number;
  readonly reducedMotion: boolean;
  readonly showLabels: boolean;
  readonly showTerritory: boolean;
  readonly textScale: number;
  readonly selectedUnitId: string | null;
  readonly hoverTarget: HoverTarget | null;
}

function drawHexTileFlat(ctx: Canvas2DSink, c: MapHexCell, camera: CameraState, width: number, height: number): void {
  const p = axialToWorld(c.q, c.r);
  const s = worldToScreen(p.x, p.y, camera, width, height);
  const r = HEX_RADIUS * camera.zoom * 1.04;
  if (s.x < -r * 2 || s.x > width + r * 2 || s.y < -r * 2 || s.y > height + r * 2) return;
  tracePoly(ctx, hexTop(s.x, s.y, r));
  if (!c.explored) { ctx.setFill("#0c1016"); ctx.fill(); return; }
  if (!fillTexturedCell(ctx, c, s.x, s.y, r)) { ctx.setFill(hexPalette(c).top); ctx.fill(); }
  ctx.setStroke("rgba(45, 212, 191, 0.22)", 0.8); ctx.stroke();
}

const URGENCY: Readonly<Record<StructureView["status"], number>> = { FAULTED: 2, IN_PROGRESS: 1, OPERATIONAL: 0 };

function mostUrgent(structures: readonly StructureView[]): StructureView | undefined {
  return [...structures].sort((a, b) => URGENCY[b.status] - URGENCY[a.status])[0];
}

function drawSiteDot(ctx: Canvas2DSink, x: number, y: number, r: number, color: string): void {
  ctx.setFill(color); ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
  ctx.setStroke("rgba(2, 6, 12, 0.9)", 1.4); ctx.stroke();
}

/** Landmarks sit upper left of the hex and structures upper right, clear of the robot in the middle. Returns the space they took. */
function drawRegionalSites(ctx: Canvas2DSink, state: SectorBootstrap, camera: CameraState, width: number, height: number): ScreenBox[] {
  const taken: ScreenBox[] = [];
  const hexR = HEX_RADIUS * camera.zoom;
  const r = siteRadius(camera.zoom);
  for (const c of state.cells) {
    if (!c.explored || (!c.poi && c.structures.length === 0)) continue;
    const w = axialToWorld(c.q, c.r);
    const p = worldToScreen(w.x, w.y, camera, width, height);
    const y = p.y - hexR * 0.38;
    const st = mostUrgent(c.structures);
    if (c.poi) taken.push({ x: p.x - hexR * 0.46 - r, y: y - r, w: r * 2, h: r * 2 });
    if (st) taken.push({ x: p.x + hexR * 0.46 - r, y: y - r, w: r * 2, h: r * 2 });
    if (c.poi) {
      if (r >= SITE_DOT_R) drawIconChip(ctx, p.x - hexR * 0.46, y, r, isStripped(c.poi) ? "alert" : poiIcon(c.poi.kind), poiTone(c.poi));
      else drawSiteDot(ctx, p.x - hexR * 0.46, y, r * 0.7, poiTone(c.poi));
    }
    if (!st) continue;
    if (r >= SITE_DOT_R || st.status === "FAULTED") drawIconChip(ctx, p.x + hexR * 0.46, y, Math.max(SITE_DOT_R, r), structureMark(st), structureTone(st));
    else drawSiteDot(ctx, p.x + hexR * 0.46, y, r, structureTone(st));
  }
  return taken;
}

function drawPin(ctx: Canvas2DSink, c: UnitCluster, r: number, selected: boolean): void {
  const status = resolveUnitStatus(c.lead);
  const ring = selected ? "#fde047" : status.pulse ? status.border : c.lead.accentColor;
  ctx.setFill("rgba(2, 4, 8, 0.45)"); ctx.beginPath(); ctx.arc(c.x, c.y + 2, r + 2, 0, Math.PI * 2); ctx.fill();
  ctx.setFill("#1b2634"); ctx.beginPath(); ctx.arc(c.x, c.y, r, 0, Math.PI * 2); ctx.fill();
  ctx.setStroke(ring, selected ? 3 : 2.4); ctx.stroke();
  const sprite = getSprite(unitSpriteKey(c.lead.loadout));
  if (sprite && ctx.drawCanvasImage) ctx.drawCanvasImage(sprite, c.x - r, c.y - r * 1.04, r * 2, r * 2);
  else drawIcon(ctx, "dots", c.x, c.y, r * 1.3, ring);
}

function drawCountBadge(ctx: Canvas2DSink, x: number, y: number, count: number, textScale: number): void {
  const fs = 12 * textScale;
  ctx.setFont(mapFont(fs));
  const text = String(count);
  const w = Math.max(fs + 6, ctx.measureTextWidth(text) + 9);
  ctx.setFill("#f1f5f9"); ctx.beginPath(); ctx.roundRect(x - w / 2, y - fs / 2 - 3, w, fs + 6, (fs + 6) / 2); ctx.fill();
  ctx.setStroke("rgba(2, 6, 12, 0.9)", 1.5); ctx.stroke();
  ctx.setFill("#0f172a"); ctx.fillText(text, x - ctx.measureTextWidth(text) / 2, y + fs * 0.35);
}

function drawUnitPins(ctx: Canvas2DSink, clusters: readonly UnitCluster[], r: number, width: number, opts: RegionalOptions, labels: FloatingLabelItem[]): ScreenBox[] {
  const hoveredId = opts.hoverTarget?.kind === "unit" ? opts.hoverTarget.unitId : null;
  const roomForNames = clusters.length <= nameLimit(width);
  for (const c of clusters) {
    const status = resolveUnitStatus(c.lead);
    const selected = c.units.some((u) => u.unitId === opts.selectedUnitId);
    const hovered = c.units.some((u) => u.unitId === hoveredId);
    drawPin(ctx, c, hovered ? r * 1.12 : r, selected);
    if (status.pulse) drawOverheadStatusEmblem(ctx, status, c.x + r * 0.72, c.y - r * 0.72, Math.max(8, r * 0.46), opts.timeMs, opts.reducedMotion);
    if (c.units.length > 1) drawCountBadge(ctx, c.x + r * 0.8, c.y + r * 0.72, c.units.length, opts.textScale);
    const wanted = selected || hovered || status.alert;
    if (!wanted && !roomForNames) continue;
    const name = c.units.length > 1 ? `${c.lead.callsign} +${String(c.units.length - 1)}` : c.lead.callsign;
    labels.push({
      x: c.x, y: c.y + r + 18, altY: c.y - r - 18, text: wanted ? `${name} · ${status.label}` : name, bg: LABEL_BG, textColor: "#f8fafc",
      accent: status.alert ? status.border : c.lead.accentColor, priority: selected ? 100 : hovered ? 98 : status.alert ? 90 : 40,
    });
  }
  return clusters.map((c) => ({ x: c.x - r, y: c.y - r, w: r * 2, h: r * 2 }));
}

/** Pointing at a hex names what stands on it. */
function hoveredSiteLabel(state: SectorBootstrap, camera: CameraState, width: number, height: number, target: HoverTarget | null): FloatingLabelItem[] {
  if (target?.kind !== "hex") return [];
  const cell = state.cells.find((c) => c.h3Index === target.h3Index);
  if (!cell?.explored) return [];
  const names = [...(cell.poi ? [formatPoi(cell.poi.kind)] : []), ...cell.structures.map((s) => formatStructure(s.template))];
  if (names.length === 0) return [];
  const w = axialToWorld(cell.q, cell.r);
  const p = worldToScreen(w.x, w.y, camera, width, height);
  return [{ x: p.x, y: p.y - HEX_RADIUS * camera.zoom * 0.5 - 24, text: names.join(" · "), accent: "#94a3b8", bg: LABEL_BG, textColor: "#f8fafc", priority: 99 }];
}

export function renderRegionalLayer(ctx: Canvas2DSink, state: SectorBootstrap, camera: CameraState, width: number, height: number, opts: RegionalOptions): void {
  const { timeMs, reducedMotion } = opts;
  drawOuterHorizonHexes(ctx, state.cells, camera, width, height, false);
  for (const c of state.cells) drawHexTileFlat(ctx, c, camera, width, height);
  drawTerritoryOverlay(ctx, state.cells, camera, width, height, { tactical: false, showTerritory: opts.showTerritory });
  drawRegionalFogOverlay(ctx, state, camera, width, height, timeMs, reducedMotion);
  drawOuterHorizonFog(ctx, state.cells, camera, width, height, timeMs, reducedMotion, false);
  const marks = drawRegionalSites(ctx, state, camera, width, height);
  const labels = hoveredSiteLabel(state, camera, width, height, opts.hoverTarget);
  const pins = drawUnitPins(ctx, clusterUnits(state.units, camera, width, height), pinRadius(camera.zoom), width, opts, labels);
  if (opts.showLabels) drawResolvedLabels(ctx, labels, width, height, opts.textScale, [...pins, ...marks]);
}
