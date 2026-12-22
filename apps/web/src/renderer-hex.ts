import type { Canvas2DSink } from "./canvas-port.js";
import { POI_OFFSET, STRUCT_SLOT_OFFSETS } from "./hover-pick.js";
import { HEX_RADIUS, ISO_Y_SCALE, elevationHeightPx } from "./renderer-geometry.js";
import type { FloatingLabelItem } from "./renderer-labels.js";
import { drawStructureIcon } from "./renderer-structures.js";
import { biomeSpriteKey, getSprite, poiSpriteKey } from "./sprite-atlas.js";
import type { MapHexCell, StructureView } from "./types.js";

interface HexPalette {
  readonly top: string; readonly left: string; readonly right: string; readonly stroke: string;
}

export function hexPalette(cell: MapHexCell): HexPalette {
  if (!cell.explored) return { top: "#0f141b", left: "#090c11", right: "#0c1016", stroke: "#18202c" };
  if (cell.isWater && !cell.fordableRuin) return { top: "#103a4c", left: "#09232f", right: "#0d2f3f", stroke: "#235f78" };
  if (cell.fordableRuin) return { top: "#525d69", left: "#303842", right: "#3e4854", stroke: "#8a99a8" };
  if (cell.soilHealth >= 0.65 && cell.biomass >= 0.5 && cell.airPurity >= 0.55) {
    return { top: "#1f7a54", left: "#114a33", right: "#186244", stroke: "#4ade80" };
  }
  if (cell.soilHealth >= 0.45) return { top: "#4f7254", left: "#304734", right: "#3f5d44", stroke: "#86efac" };
  if (cell.stripScar === true || cell.biome === "east_refinery_slag" || cell.biome === "petrochemical_slag") {
    return { top: "#3b2c2a", left: "#211817", right: "#2e2220", stroke: "#694d48" };
  }
  if (cell.biome === "coastal_urban_slag" || cell.biome === "south_cleanroom_ruin") {
    return { top: "#4c525c", left: "#2d3138", right: "#3b4149", stroke: "#7a828f" };
  }
  if (cell.biome === "west_alkaline_ridge" || cell.biome === "alkaline_serpentine_ridge") {
    return { top: "#9c9d89", left: "#626354", right: "#7d7e6c", stroke: "#c4c5b2" };
  }
  if (cell.biome === "geothermal_badlands") return { top: "#73422f", left: "#47271b", right: "#5c3424", stroke: "#b8744c" };
  if (cell.biome === "scoured_ridge_hardpan" || cell.elevationM >= 55) return { top: "#9e744e", left: "#63462d", right: "#805c3c", stroke: "#c49a70" };
  if (cell.elevationM <= 26) return { top: "#825b3b", left: "#523822", right: "#69482e", stroke: "#a67a54" };
  return { top: "#996c45", left: "#614329", right: "#7d5737", stroke: "#be9268" };
}

function hexVertices(cx: number, cy: number, radius: number): readonly { x: number; y: number }[] {
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i < 6; i += 1) {
    const angle = (Math.PI / 180) * (60 * i - 30);
    pts.push({ x: cx + Math.cos(angle) * radius, y: cy + Math.sin(angle) * radius * ISO_Y_SCALE });
  }
  return pts;
}

function tracePoly(ctx: Canvas2DSink, pts: readonly { x: number; y: number }[]): void {
  const first = pts[0]; if (!first) return;
  ctx.beginPath(); ctx.moveTo(first.x, first.y);
  for (let i = 1; i < pts.length; i += 1) { const pt = pts[i]; if (pt) ctx.lineTo(pt.x, pt.y); }
  ctx.closePath();
}

function drawPolygon(ctx: Canvas2DSink, pts: readonly { x: number; y: number }[], fill: string, stroke?: string, width = 1): void {
  tracePoly(ctx, pts); ctx.setFill(fill); ctx.fill();
  if (stroke !== undefined) { ctx.setStroke(stroke, width); ctx.stroke(); }
}

function drawTexturedTop(ctx: Canvas2DSink, cell: MapHexCell, top: readonly { x: number; y: number }[], cx: number, topY: number, radius: number, pal: HexPalette, highlighted: boolean): void {
  const tex = getSprite(biomeSpriteKey(cell));
  if (tex && ctx.setPatternFill && ctx.translate && ctx.scale) {
    const patScale = (radius * 2.1) / 256;
    ctx.save?.();
    ctx.translate(cx - radius, topY - radius * ISO_Y_SCALE);
    ctx.scale(patScale, patScale);
    const localPts = top.map((p) => ({ x: (p.x - (cx - radius)) / patScale, y: (p.y - (topY - radius * ISO_Y_SCALE)) / patScale }));
    tracePoly(ctx, localPts);
    ctx.setPatternFill(tex);
    ctx.fill();
    if (cell.soilHealth >= 0.45 && cell.soilHealth < 0.65) {
      ctx.setFill("rgba(34, 197, 94, 0.22)"); ctx.fill();
    }
    ctx.restore?.();
    tracePoly(ctx, top);
    ctx.setStroke(highlighted ? "#fde047" : "rgba(255,255,255,0.16)", highlighted ? 2.4 : 0.9);
    ctx.stroke();
    return;
  }
  drawPolygon(ctx, top, pal.top, highlighted ? "#fde047" : pal.stroke, highlighted ? 2.4 : 1);
}

export function drawHexPrism(
  ctx: Canvas2DSink,
  cell: MapHexCell,
  cx: number,
  cy: number,
  zoom: number,
  timeMs: number,
  reducedMotion: boolean,
  highlighted: boolean,
  labels?: FloatingLabelItem[],
  hoveredPoi = false,
  hoveredStructureId: string | null = null,
): void {
  const radius = HEX_RADIUS * zoom;
  const h = elevationHeightPx(cell) * zoom;
  const topY = cy - h;
  const pal = hexPalette(cell);
  const top = hexVertices(cx, topY, radius);
  const bot = hexVertices(cx, cy, radius);
  if (top[1] && top[2] && top[3] && bot[1] && bot[2] && bot[3]) {
    drawPolygon(ctx, [top[2], top[3], bot[3], bot[2]], pal.left);
    drawPolygon(ctx, [top[1], top[2], bot[2], bot[1]], pal.right);
  }
  if (!cell.explored) {
    drawPolygon(ctx, top, pal.top, highlighted ? "#fde047" : pal.stroke, highlighted ? 2 : 0.7);
    return;
  }
  drawTexturedTop(ctx, cell, top, cx, topY, radius, pal, highlighted);
  if (highlighted) {
    tracePoly(ctx, top); ctx.setFill("rgba(253, 224, 71, 0.08)"); ctx.fill();
  }
  if (cell.isWater && !cell.fordableRuin && !reducedMotion) {
    const wave = Math.sin(timeMs / 900 + cx * 0.03) * 4 * zoom;
    ctx.setStroke("rgba(125, 211, 252, 0.25)", 1.1);
    ctx.beginPath(); ctx.moveTo(cx - 12 * zoom + wave, topY); ctx.lineTo(cx + 8 * zoom + wave, topY); ctx.stroke();
  }
  drawHexFeatures(ctx, cell, cx, topY, zoom, timeMs, reducedMotion, labels, hoveredPoi, hoveredStructureId);
}

function drawCanopyAndFauna(ctx: Canvas2DSink, cx: number, cy: number, z: number, mature: boolean, timeMs: number, reducedMotion: boolean): void {
  const img = getSprite("flora-canopy");
  if (img && ctx.drawCanvasImage) {
    const sz = 44 * z;
    ctx.drawCanvasImage(img, cx - sz / 2, cy - sz * 0.72, sz, sz);
  } else {
    for (const [ox, oy] of [[-10, -2], [8, -5], [0, 5]] as const) {
      ctx.setFill("#5c3d28"); ctx.fillRect(cx + (ox - 1.5) * z, cy + oy * z, 3 * z, 6 * z);
      ctx.setFill("#10b981"); ctx.beginPath(); ctx.arc(cx + ox * z, cy + (oy - 3) * z, 6 * z, 0, Math.PI * 2); ctx.fill();
    }
  }
  if (mature) {
    const phase = reducedMotion ? 0 : timeMs / 700;
    ctx.setFill("#fef08a"); ctx.beginPath();
    ctx.arc(cx + Math.cos(phase) * 12 * z, cy - 12 * z + Math.sin(phase * 1.4) * 4 * z, 2 * z, 0, Math.PI * 2); ctx.fill();
  }
}

function drawNaturalPoi(ctx: Canvas2DSink, kind: string, px: number, py: number, z: number, timeMs: number): void {
  if (kind === "clean_spring") {
    ctx.setFill("#0ea5e9"); ctx.beginPath(); ctx.ellipse(px, py, 8 * z, 4 * z, 0, 0, Math.PI * 2); ctx.fill();
    ctx.setStroke("#bae6fd", 1.3 * z); ctx.stroke();
  } else if (kind === "black_box") {
    const pulse = 3 + ((timeMs / 160) % 7);
    ctx.setStroke("#f59e0b", 1.4 * z); ctx.beginPath(); ctx.arc(px, py - 2 * z, pulse * z, 0, Math.PI * 2); ctx.stroke();
    ctx.setFill("#f97316"); ctx.fillRect(px - 3 * z, py - 4 * z, 6 * z, 5 * z);
  } else if (kind === "geothermal_vent") {
    const rise = ((timeMs / 650) % 1) * 10 * z;
    ctx.setFill("rgba(226, 232, 240, 0.5)"); ctx.beginPath(); ctx.arc(px, py - 6 * z - rise, 6 * z, 0, Math.PI * 2); ctx.fill();
  } else if (kind === "debris_crater") {
    ctx.setFill("rgba(15, 20, 28, 0.65)"); ctx.beginPath(); ctx.ellipse(px, py, 9 * z, 4.5 * z, 0, 0, Math.PI * 2); ctx.fill();
    ctx.setStroke("#f59e0b", 1.5 * z); ctx.stroke();
  } else if (kind === "alkaline_ridge") {
    drawPolygon(ctx, [{ x: px - 6 * z, y: py + 1 * z }, { x: px - 2 * z, y: py - 9 * z }, { x: px + 2 * z, y: py - 5 * z }, { x: px + 5 * z, y: py + 2 * z }], "#c8c9b8", "#6f7162", 0.9 * z);
    drawPolygon(ctx, [{ x: px + 1 * z, y: py + 2 * z }, { x: px + 5 * z, y: py - 7 * z }, { x: px + 8 * z, y: py + 1 * z }], "#9b9d8b", "#595b4e", 0.8 * z);
  }
}

function poiPinSpec(poi: NonNullable<MapHexCell["poi"]>): { readonly text: string; readonly accent: string } | null {
  if (poi.kind === "bio_vault") {
    return poi.intactCryoCore !== false
      ? { text: `❄ BIO-VAULT · ${String(poi.bioSamplesRemaining ?? 3)}`, accent: "#2dd4bf" }
      : { text: "⚠ BIO-VAULT STRIPPED", accent: "#f87171" };
  }
  if (poi.kind === "urban_ruin") return { text: "🏚 URBAN RUIN", accent: "#fcd34d" };
  if (poi.kind === "fordable_ruin") return { text: "🌉 BRIDGE FORD", accent: "#94a3b8" };
  if (poi.kind === "clean_spring") return { text: "💧 SPRING", accent: "#38bdf8" };
  if (poi.kind === "refinery_slag") return { text: "🏭 REFINERY", accent: "#fb923c" };
  if (poi.kind === "tech_ruin") return { text: "📡 TECH RUIN", accent: "#a78bfa" };
  return null;
}

const STRUCT_TAG: Readonly<Record<StructureView["template"], string>> = {
  solar_pad: "⚡ SOLAR",
  storage_depot: "📦 DEPOT",
  shelter_repair_bay: "🛡 SHELTER",
  wind_turbine: "💨 WIND",
  battery_bank: "🔋 BATT",
  seed_bed: "🌱 SEED",
  soil_neutralizer: "🧪 SOIL",
  water_condenser: "💧 WATER",
  radio_relay: "📡 RELAY",
  geothermal_tap: "♨ GEO",
  sensor_mast: "📶 SENSOR",
  slag_burner: "🔥 SLAG",
};

function drawPoiScanFx(ctx: Canvas2DSink, px: number, py: number, sz: number, kind: string, timeMs: number, reducedMotion: boolean): void {
  const color = kind === "bio_vault" || kind === "clean_spring" ? "#2dd4bf" : kind === "refinery_slag" ? "#fb923c" : "#fcd34d";
  const hw = sz * 0.5; const top = py - sz * 0.76; const bot = py + sz * 0.2; const arm = Math.max(7, sz * 0.17);
  ctx.setStroke(color, 2);
  ctx.beginPath();
  ctx.moveTo(px - hw, top + arm); ctx.lineTo(px - hw, top); ctx.lineTo(px - hw + arm, top);
  ctx.moveTo(px + hw - arm, top); ctx.lineTo(px + hw, top); ctx.lineTo(px + hw, top + arm);
  ctx.moveTo(px - hw, bot - arm); ctx.lineTo(px - hw, bot); ctx.lineTo(px - hw + arm, bot);
  ctx.moveTo(px + hw - arm, bot); ctx.lineTo(px + hw, bot); ctx.lineTo(px + hw, bot - arm);
  ctx.stroke();
  const sweep = reducedMotion ? 0.5 : (Math.sin(timeMs / 420) + 1) / 2;
  const sy = top + (bot - top) * sweep;
  ctx.setStroke(color, 1.6);
  ctx.beginPath(); ctx.moveTo(px - hw + 3, sy); ctx.lineTo(px + hw - 3, sy); ctx.stroke();
}

function queuePoiPin(labels: FloatingLabelItem[] | undefined, poi: NonNullable<MapHexCell["poi"]>, px: number, py: number, z: number, sz: number): void {
  if (!labels || z < 0.56) return;
  const spec = poiPinSpec(poi);
  if (!spec) return;
  labels.push({ x: px, y: py - sz * 0.65, text: spec.text, accent: spec.accent, bg: "rgba(7, 11, 17, 0.92)", textColor: spec.accent, priority: 4, fontSize: 9.5 });
}

function drawPoiGlyph(ctx: Canvas2DSink, cell: MapHexCell, cx: number, cy: number, z: number, timeMs: number, reducedMotion: boolean, labels?: FloatingLabelItem[], hoveredPoi = false): void {
  const poi = cell.poi; if (!poi) return;
  const px = cx + POI_OFFSET[0] * z; const py = cy + POI_OFFSET[1] * z;
  const key = poiSpriteKey(poi.kind);
  const img = key ? getSprite(key) : null;
  const baseSz = poi.kind === "fordable_ruin" ? Math.max(54, Math.min(104, 72 * z)) : Math.max(48, Math.min(92, 62 * z));
  const sz = hoveredPoi ? baseSz * 1.07 : baseSz;
  if (poi.kind === "bio_vault" && poi.intactCryoCore && ctx.setRadialGradientFill) {
    const pulse = reducedMotion ? 26 : 24 + Math.sin(timeMs / 500) * 4;
    ctx.setRadialGradientFill(px, py - 6 * z, 2, px, py - 6 * z, pulse * z, [{ offset: 0, color: "rgba(45, 212, 191, 0.45)" }, { offset: 1, color: "rgba(45, 212, 191, 0)" }]);
    ctx.beginPath(); ctx.arc(px, py - 6 * z, pulse * z, 0, Math.PI * 2); ctx.fill();
  }
  if (img && ctx.drawCanvasImage) {
    ctx.setFill("rgba(2, 4, 8, 0.5)");
    ctx.beginPath(); ctx.ellipse(px, py + 2 * z, sz * 0.34, sz * 0.16, 0, 0, Math.PI * 2); ctx.fill();
    ctx.drawCanvasImage(img, px - sz / 2, py - sz * 0.72, sz, sz);
    if (hoveredPoi) drawPoiScanFx(ctx, px, py, sz, poi.kind, timeMs, reducedMotion);
    queuePoiPin(labels, poi, px, py, z, sz);
    return;
  }
  if (poi.kind === "bio_vault") {
    ctx.setFill(poi.intactCryoCore ? "#0d9488" : "#64748b"); ctx.beginPath(); ctx.arc(px, py, 8 * z, 0, Math.PI * 2); ctx.fill();
    ctx.setStroke(poi.intactCryoCore ? "#99f6e4" : "#f97316", 1.8 * z); ctx.stroke();
  } else if (poi.kind === "fordable_ruin") {
    ctx.setFill("#94a3b8"); ctx.fillRect(cx - 12 * z, cy - 3 * z, 24 * z, 5 * z);
  } else if (poi.kind === "tech_ruin" || poi.kind === "refinery_slag") {
    ctx.setFill(poi.kind === "refinery_slag" ? "#7c2d12" : "#475569"); ctx.fillRect(px - 6 * z, py - 12 * z, 7 * z, 13 * z);
  } else {
    drawNaturalPoi(ctx, poi.kind, px, py, z, timeMs);
  }
  if (hoveredPoi) drawPoiScanFx(ctx, px, py, sz, poi.kind, timeMs, reducedMotion);
  queuePoiPin(labels, poi, px, py, z, sz);
}

function drawHexFeatures(ctx: Canvas2DSink, cell: MapHexCell, cx: number, cy: number, z: number, timeMs: number, reducedMotion: boolean, labels?: FloatingLabelItem[], hoveredPoi = false, hoveredStructureId: string | null = null): void {
  if (cell.soilHealth >= 0.65 && cell.biomass >= 0.5 && cell.airPurity >= 0.55) {
    drawCanopyAndFauna(ctx, cx, cy, z, cell.clusterMature === true, timeMs, reducedMotion);
  }
  drawPoiGlyph(ctx, cell, cx, cy, z, timeMs, reducedMotion, labels, hoveredPoi);
  if (cell.groundItems && Object.keys(cell.groundItems).length > 0) {
    ctx.setFill("#d97706"); ctx.fillRect(cx - 16 * z, cy - 2 * z, 7 * z, 5 * z);
    ctx.setStroke("#fef3c7", 1 * z); ctx.strokeRect(cx - 16 * z, cy - 2 * z, 7 * z, 5 * z);
  }
  for (let i = 0; i < cell.structures.length; i += 1) {
    const st = cell.structures[i];
    if (!st) continue;
    const slot = STRUCT_SLOT_OFFSETS[i % STRUCT_SLOT_OFFSETS.length] ?? [26, -10];
    const sx = cx + slot[0] * z;
    const sy = cy + slot[1] * z;
    drawStructureIcon(ctx, st, sx, sy, z, timeMs, reducedMotion, st.id === hoveredStructureId);
    if (labels && z >= 0.56) {
      const accent = st.status === "OPERATIONAL" ? "#4ade80" : st.status === "IN_PROGRESS" ? "#fbbf24" : "#f87171";
      labels.push({ x: sx, y: sy - 46 * z, text: STRUCT_TAG[st.template], accent, bg: "rgba(7, 11, 17, 0.92)", textColor: accent, priority: 3, fontSize: 9.5 });
    }
  }
}
