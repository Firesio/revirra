import type { Canvas2DSink } from "./canvas-port.js";
import { HEX_RADIUS, ISO_Y_SCALE, elevationHeightPx } from "./renderer-geometry.js";
import { drawStructureIcon } from "./renderer-structures.js";
import type { MapHexCell } from "./types.js";

interface HexPalette {
  readonly top: string;
  readonly left: string;
  readonly right: string;
  readonly stroke: string;
}

export function hexPalette(cell: MapHexCell): HexPalette {
  if (!cell.explored) return { top: "#243040", left: "#18212e", right: "#1d2836", stroke: "#3c4b60" };
  if (cell.isWater && !cell.fordableRuin) return { top: "#164d68", left: "#0e3142", right: "#123f56", stroke: "#2d789c" };
  if (cell.fordableRuin) return { top: "#607080", left: "#3d4955", right: "#4e5c69", stroke: "#94a9bd" };
  if (cell.soilHealth >= 0.65 && cell.biomass >= 0.5 && cell.airPurity >= 0.55) {
    return { top: "#1f9d6c", left: "#126344", right: "#187f57", stroke: "#5eead4" };
  }
  if (cell.soilHealth >= 0.45) return { top: "#5a8c67", left: "#395c42", right: "#487354", stroke: "#86efac" };
  if (cell.stripScar === true || cell.biome === "east_refinery_slag" || cell.biome === "petrochemical_slag") {
    return { top: "#523f3e", left: "#332626", right: "#423232", stroke: "#8a6864" };
  }
  if (cell.biome === "coastal_urban_slag" || cell.biome === "south_cleanroom_ruin") {
    return { top: "#5f6875", left: "#3e454e", right: "#4e5662", stroke: "#94a3b8" };
  }
  if (cell.biome === "west_alkaline_ridge" || cell.biome === "alkaline_serpentine_ridge") {
    return { top: "#b8bfa8", left: "#7c836f", right: "#98a089", stroke: "#d9dfd0" };
  }
  if (cell.biome === "geothermal_badlands") {
    return { top: "#8c553e", left: "#5c3526", right: "#734431", stroke: "#d99b66" };
  }
  if (cell.biome === "scoured_ridge_hardpan" || cell.elevationM >= 55) {
    return { top: "#be9268", left: "#826041", right: "#9e7752", stroke: "#deb78c" };
  }
  if (cell.elevationM <= 26) return { top: "#9e734e", left: "#694a30", right: "#7e5a3b", stroke: "#bd926b" };
  return { top: "#b5865a", left: "#7c5838", right: "#946b45", stroke: "#d4aa80" };
}

function hexVertices(cx: number, cy: number, radius: number): readonly { x: number; y: number }[] {
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i < 6; i += 1) {
    const angle = (Math.PI / 180) * (60 * i - 30);
    pts.push({ x: cx + Math.cos(angle) * radius, y: cy + Math.sin(angle) * radius * ISO_Y_SCALE });
  }
  return pts;
}

function drawPolygon(ctx: Canvas2DSink, pts: readonly { x: number; y: number }[], fill: string, stroke?: string, width = 1): void {
  const first = pts[0];
  if (first === undefined) return;
  ctx.beginPath();
  ctx.moveTo(first.x, first.y);
  for (let i = 1; i < pts.length; i += 1) {
    const pt = pts[i];
    if (pt !== undefined) ctx.lineTo(pt.x, pt.y);
  }
  ctx.closePath();
  ctx.setFill(fill);
  ctx.fill();
  if (stroke !== undefined) {
    ctx.setStroke(stroke, width);
    ctx.stroke();
  }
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
  drawPolygon(ctx, top, pal.top, highlighted ? "#fde047" : pal.stroke, highlighted ? 2.4 : 1);
  if (!cell.explored) {
    drawFogCloud(ctx, cx, topY, radius, timeMs, reducedMotion);
    return;
  }
  if (cell.isWater && !cell.fordableRuin && !reducedMotion) {
    const wave = Math.sin(timeMs / 900 + cx * 0.03) * 4 * zoom;
    ctx.setStroke("rgba(125, 211, 252, 0.25)", 1.1);
    ctx.beginPath();
    ctx.moveTo(cx - 12 * zoom + wave, topY);
    ctx.lineTo(cx + 8 * zoom + wave, topY);
    ctx.stroke();
  }
  drawHexFeatures(ctx, cell, cx, topY, zoom, timeMs, reducedMotion);
}

function drawFogCloud(ctx: Canvas2DSink, cx: number, cy: number, radius: number, timeMs: number, reducedMotion: boolean): void {
  const drift = reducedMotion ? 0 : Math.sin(timeMs / 1600 + cx * 0.02) * 3;
  ctx.setFill("rgba(148, 163, 184, 0.22)");
  ctx.beginPath();
  ctx.arc(cx - radius * 0.2 + drift, cy, radius * 0.34, 0, Math.PI * 2);
  ctx.arc(cx + radius * 0.18 + drift, cy - radius * 0.08, radius * 0.28, 0, Math.PI * 2);
  ctx.fill();
}

function drawCanopyAndFauna(ctx: Canvas2DSink, cx: number, cy: number, z: number, mature: boolean, timeMs: number, reducedMotion: boolean): void {
  const offsets: readonly (readonly [number, number])[] = [[-10, -2], [8, -5], [0, 5]];
  for (const [ox, oy] of offsets) {
    const tx = cx + ox * z;
    const ty = cy + oy * z;
    ctx.setFill("#5c3d28");
    ctx.fillRect(tx - 1.5 * z, ty, 3 * z, 6 * z);
    ctx.setFill("#10b981");
    ctx.beginPath();
    ctx.arc(tx, ty - 3 * z, 6 * z, 0, Math.PI * 2);
    ctx.fill();
  }
  if (mature) {
    const phase = reducedMotion ? 0 : timeMs / 700;
    ctx.setFill("#fef08a");
    ctx.beginPath();
    ctx.arc(cx + Math.cos(phase) * 11 * z, cy - 12 * z + Math.sin(phase * 1.4) * 4 * z, 2 * z, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawNaturalPoi(ctx: Canvas2DSink, kind: string, px: number, py: number, z: number, timeMs: number): void {
  if (kind === "clean_spring") {
    ctx.setFill("#0ea5e9"); ctx.beginPath(); ctx.ellipse(px, py, 8 * z, 4 * z, 0, 0, Math.PI * 2); ctx.fill();
    ctx.setStroke("#bae6fd", 1.3 * z); ctx.stroke();
  } else if (kind === "black_box") {
    const pulse = 3 + ((timeMs / 160) % 5);
    ctx.setStroke("#f59e0b", 1.3 * z); ctx.beginPath(); ctx.arc(px, py - 2 * z, pulse * z, 0, Math.PI * 2); ctx.stroke();
    ctx.setFill("#f97316"); ctx.fillRect(px - 3 * z, py - 4 * z, 6 * z, 5 * z);
  } else if (kind === "geothermal_vent") {
    ctx.setFill("rgba(241, 245, 249, 0.72)"); ctx.beginPath(); ctx.arc(px, py - 8 * z, 6 * z, 0, Math.PI * 2); ctx.fill();
  } else if (kind === "debris_crater") {
    ctx.setFill("rgba(30, 41, 59, 0.55)"); ctx.beginPath(); ctx.ellipse(px, py, 9 * z, 4.5 * z, 0, 0, Math.PI * 2); ctx.fill();
    ctx.setStroke("#f59e0b", 1.5 * z); ctx.stroke();
  } else if (kind === "alkaline_ridge") {
    ctx.setFill("#e2e8f0"); ctx.fillRect(px - 4 * z, py - 8 * z, 8 * z, 8 * z);
  }
}

function drawPoiGlyph(ctx: Canvas2DSink, cell: MapHexCell, cx: number, cy: number, z: number, timeMs: number): void {
  const poi = cell.poi;
  if (!poi) return;
  const px = cx - 11 * z;
  const py = cy + 2 * z;
  if (poi.kind === "fordable_ruin") {
    ctx.setFill("#94a3b8"); ctx.fillRect(cx - 12 * z, cy - 3 * z, 24 * z, 5 * z);
    ctx.setFill("#475569"); ctx.fillRect(cx - 9 * z, cy + 2 * z, 4 * z, 5 * z); ctx.fillRect(cx + 5 * z, cy + 2 * z, 4 * z, 5 * z);
  } else if (poi.kind === "bio_vault") {
    ctx.setFill(poi.intactCryoCore ? "#0d9488" : "#64748b"); ctx.beginPath(); ctx.arc(px, py, 8 * z, 0, Math.PI * 2); ctx.fill();
    ctx.setStroke(poi.intactCryoCore ? "#99f6e4" : "#f97316", 1.8 * z); ctx.stroke();
  } else if (poi.kind === "tech_ruin" || poi.kind === "refinery_slag") {
    ctx.setFill(poi.kind === "refinery_slag" ? "#7c2d12" : "#475569"); ctx.fillRect(px - 6 * z, py - 12 * z, 7 * z, 13 * z);
    ctx.setFill("#fbbf24"); ctx.fillRect(px - 4 * z, py - 9 * z, 2 * z, 2 * z);
  } else {
    drawNaturalPoi(ctx, poi.kind, px, py, z, timeMs);
  }
}

function drawHexFeatures(ctx: Canvas2DSink, cell: MapHexCell, cx: number, cy: number, z: number, timeMs: number, reducedMotion: boolean): void {
  if (cell.soilHealth >= 0.65 && cell.biomass >= 0.5 && cell.airPurity >= 0.55) {
    drawCanopyAndFauna(ctx, cx, cy, z, cell.clusterMature === true, timeMs, reducedMotion);
  }
  drawPoiGlyph(ctx, cell, cx, cy, z, timeMs);
  if (cell.groundItems && Object.keys(cell.groundItems).length > 0) {
    ctx.setFill("#d97706");
    ctx.fillRect(cx - 14 * z, cy - 10 * z, 6 * z, 5 * z);
    ctx.setStroke("#fef3c7", 1 * z);
    ctx.strokeRect(cx - 14 * z, cy - 10 * z, 6 * z, 5 * z);
  }
  for (const st of cell.structures) {
    drawStructureIcon(ctx, st, cx + 12 * z, cy - 6 * z, z, timeMs, reducedMotion);
  }
}
