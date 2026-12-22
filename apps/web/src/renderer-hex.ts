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
  if (!cell.explored) return { top: "#2c3645", left: "#1e2633", right: "#242e3d", stroke: "#475569" };
  if (cell.isWater && !cell.fordableRuin) return { top: "#1e5170", left: "#13364d", right: "#18435e", stroke: "#2d6f96" };
  if (cell.fordableRuin) return { top: "#5b6b78", left: "#3b4752", right: "#485663", stroke: "#8aa0b2" };
  if (cell.soilHealth >= 0.65 && cell.biomass >= 0.5 && cell.airPurity >= 0.55) {
    return { top: "#22966a", left: "#146144", right: "#197854", stroke: "#5eead4" };
  }
  if (cell.stripScar === true || cell.biome === "east_refinery_slag") {
    return { top: "#594842", left: "#382c28", right: "#473934", stroke: "#8c6d63" };
  }
  if (cell.biome === "coastal_urban_slag" || cell.biome === "south_cleanroom_ruin") {
    return { top: "#6c737d", left: "#474d56", right: "#575e68", stroke: "#94a3b8" };
  }
  if (cell.biome === "west_alkaline_ridge") return { top: "#c7b89c", left: "#8f8167", right: "#ab9b7e", stroke: "#e2d6be" };
  if (cell.elevationM >= 55) return { top: "#c18e5e", left: "#855d3a", right: "#9f7249", stroke: "#e0b58a" };
  if (cell.elevationM <= 26) return { top: "#9e724d", left: "#69492f", right: "#7e583b", stroke: "#bd916a" };
  return { top: "#b58559", left: "#7c5737", right: "#946944", stroke: "#d4a87e" };
}

function hexVertices(cx: number, cy: number, radius: number): readonly { x: number; y: number }[] {
  const pts: { x: number; y: number }[] = [];
  for (let i = 0; i < 6; i += 1) {
    const angle = (Math.PI / 180) * (60 * i - 30);
    pts.push({ x: cx + Math.cos(angle) * radius, y: cy + Math.sin(angle) * radius * ISO_Y_SCALE });
  }
  return pts;
}

function drawPolygon(
  ctx: Canvas2DSink,
  pts: readonly { x: number; y: number }[],
  fill: string,
  stroke?: string,
): void {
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
    ctx.setStroke(stroke, 1);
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
): void {
  const radius = HEX_RADIUS * zoom;
  const h = elevationHeightPx(cell) * zoom;
  const topY = cy - h;
  const palette = hexPalette(cell);
  const top = hexVertices(cx, topY, radius);
  const bot = hexVertices(cx, cy, radius);
  if (top[1] && top[2] && top[3] && bot[1] && bot[2] && bot[3]) {
    drawPolygon(ctx, [top[2], top[3], bot[3], bot[2]], palette.left);
    drawPolygon(ctx, [top[1], top[2], bot[2], bot[1]], palette.right);
  }
  drawPolygon(ctx, top, palette.top, palette.stroke);
  if (!cell.explored) {
    drawFogCloud(ctx, cx, topY, radius, timeMs, reducedMotion);
    return;
  }
  drawHexFeatures(ctx, cell, cx, topY, zoom, timeMs, reducedMotion);
}

function drawFogCloud(
  ctx: Canvas2DSink,
  cx: number,
  cy: number,
  radius: number,
  timeMs: number,
  reducedMotion: boolean,
): void {
  const drift = reducedMotion ? 0 : Math.sin(timeMs / 1600 + cx * 0.02) * 3;
  ctx.setFill("rgba(203, 213, 225, 0.24)");
  ctx.beginPath();
  ctx.arc(cx - radius * 0.22 + drift, cy, radius * 0.34, 0, Math.PI * 2);
  ctx.arc(cx + radius * 0.2 + drift, cy - radius * 0.08, radius * 0.28, 0, Math.PI * 2);
  ctx.fill();
}

function drawCanopyAndFauna(
  ctx: Canvas2DSink,
  cx: number,
  cy: number,
  zoom: number,
  mature: boolean,
  timeMs: number,
  reducedMotion: boolean,
): void {
  const offsets: readonly (readonly [number, number])[] = [[-10, -2], [8, -5], [0, 5]];
  for (const [ox, oy] of offsets) {
    const tx = cx + ox * zoom;
    const ty = cy + oy * zoom;
    ctx.setFill("#5c3d28");
    ctx.fillRect(tx - 1.5 * zoom, ty, 3 * zoom, 6 * zoom);
    ctx.setFill("#10b981");
    ctx.beginPath();
    ctx.arc(tx, ty - 3 * zoom, 6 * zoom, 0, Math.PI * 2);
    ctx.fill();
  }
  if (mature) {
    const phase = reducedMotion ? 0 : timeMs / 700;
    ctx.setFill("#fef08a");
    ctx.beginPath();
    ctx.arc(cx + Math.cos(phase) * 11 * zoom, cy - 12 * zoom + Math.sin(phase * 1.4) * 4 * zoom, 2 * zoom, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBioVaultPoi(ctx: Canvas2DSink, intact: boolean, cx: number, cy: number, zoom: number, timeMs: number): void {
  ctx.setFill(intact ? "#0d9488" : "#64748b");
  ctx.beginPath();
  ctx.arc(cx, cy, 8 * zoom, 0, Math.PI * 2);
  ctx.fill();
  ctx.setStroke(intact ? "#99f6e4" : "#f97316", 1.8 * zoom);
  ctx.stroke();
  ctx.setFill(intact ? "#ccfbf1" : "#fed7aa");
  ctx.beginPath();
  ctx.arc(cx - 2 * zoom, cy - 2 * zoom, 2.2 * zoom, 0, Math.PI * 2);
  ctx.fill();
  if (!intact && Math.floor(timeMs / 250) % 2 === 0) {
    ctx.setFill("#fb923c");
    ctx.fillRect(cx + 4 * zoom, cy - 8 * zoom, 3 * zoom, 3 * zoom);
  }
}

function drawTechRuinPoi(ctx: Canvas2DSink, cx: number, cy: number, zoom: number): void {
  ctx.setFill("#475569");
  ctx.fillRect(cx - 6 * zoom, cy - 12 * zoom, 7 * zoom, 13 * zoom);
  ctx.setFill("#334155");
  ctx.fillRect(cx + 1 * zoom, cy - 7 * zoom, 5 * zoom, 8 * zoom);
  ctx.setFill("#fbbf24");
  ctx.fillRect(cx - 4 * zoom, cy - 9 * zoom, 2 * zoom, 2 * zoom);
  ctx.fillRect(cx - 4 * zoom, cy - 5 * zoom, 2 * zoom, 2 * zoom);
}

function drawPoiGlyph(ctx: Canvas2DSink, cell: MapHexCell, cx: number, cy: number, zoom: number, timeMs: number): void {
  const poi = cell.poi;
  if (poi === undefined) return;
  const px = cx - 11 * zoom;
  const py = cy + 2 * zoom;
  if (poi.kind === "fordable_ruin") {
    ctx.setFill("#94a3b8");
    ctx.fillRect(cx - 12 * zoom, cy - 3 * zoom, 24 * zoom, 5 * zoom);
    ctx.setFill("#475569");
    ctx.fillRect(cx - 9 * zoom, cy + 2 * zoom, 4 * zoom, 5 * zoom);
    ctx.fillRect(cx + 5 * zoom, cy + 2 * zoom, 4 * zoom, 5 * zoom);
  } else if (poi.kind === "bio_vault") {
    drawBioVaultPoi(ctx, poi.intactCryoCore === true, px, py, zoom, timeMs);
  } else if (poi.kind === "tech_ruin") {
    drawTechRuinPoi(ctx, px, py, zoom);
  } else if (poi.kind === "geothermal_vent") {
    ctx.setFill("rgba(241, 245, 249, 0.72)");
    ctx.beginPath();
    ctx.arc(px, py - 8 * zoom, 6 * zoom, 0, Math.PI * 2);
    ctx.fill();
  } else if (poi.kind === "debris_crater") {
    ctx.setFill("rgba(30, 41, 59, 0.55)");
    ctx.beginPath();
    ctx.ellipse(px, py, 9 * zoom, 4.5 * zoom, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.setStroke("#f59e0b", 1.5 * zoom);
    ctx.stroke();
    ctx.setFill("#fbbf24");
    ctx.fillRect(px - 2 * zoom, py - 1.5 * zoom, 3 * zoom, 2 * zoom);
  }
}

function drawGroundCache(ctx: Canvas2DSink, cx: number, cy: number, zoom: number): void {
  const gx = cx - 10 * zoom;
  const gy = cy - 7 * zoom;
  ctx.setFill("#d97706");
  ctx.fillRect(gx - 4 * zoom, gy - 3 * zoom, 6 * zoom, 5 * zoom);
  ctx.setStroke("#fef3c7", 1 * zoom);
  ctx.strokeRect(gx - 4 * zoom, gy - 3 * zoom, 6 * zoom, 5 * zoom);
  ctx.setFill("#92400e");
  ctx.fillRect(gx + 1 * zoom, gy - 1 * zoom, 4.5 * zoom, 4 * zoom);
}

function drawDepositSpecks(ctx: Canvas2DSink, tags: readonly string[] | undefined, cx: number, cy: number, zoom: number): void {
  if (!tags || tags.length === 0) return;
  if (tags.includes("carbon_slag")) {
    ctx.setFill("rgba(30, 41, 59, 0.7)");
    ctx.fillRect(cx + 8 * zoom, cy + 4 * zoom, 3 * zoom, 2 * zoom);
    ctx.fillRect(cx + 12 * zoom, cy + 2 * zoom, 2.5 * zoom, 2.5 * zoom);
  }
  if (tags.includes("copper")) {
    ctx.setFill("rgba(234, 88, 12, 0.75)");
    ctx.fillRect(cx - 5 * zoom, cy + 7 * zoom, 2.5 * zoom, 2 * zoom);
  }
  if (tags.includes("scrap_steel")) {
    ctx.setFill("rgba(148, 163, 184, 0.75)");
    ctx.fillRect(cx + 4 * zoom, cy + 7 * zoom, 3 * zoom, 2 * zoom);
  }
}

function drawHexFeatures(
  ctx: Canvas2DSink,
  cell: MapHexCell,
  cx: number,
  cy: number,
  zoom: number,
  timeMs: number,
  reducedMotion: boolean,
): void {
  if (cell.soilHealth >= 0.65 && cell.biomass >= 0.5 && cell.airPurity >= 0.55) {
    drawCanopyAndFauna(ctx, cx, cy, zoom, cell.clusterMature === true, timeMs, reducedMotion);
  }
  drawDepositSpecks(ctx, cell.depositTags, cx, cy, zoom);
  drawPoiGlyph(ctx, cell, cx, cy, zoom, timeMs);
  if (cell.groundItems && Object.keys(cell.groundItems).length > 0) {
    drawGroundCache(ctx, cx, cy, zoom);
  }
  for (const st of cell.structures) {
    drawStructureIcon(ctx, st, cx + 12 * zoom, cy - 6 * zoom, zoom, timeMs, reducedMotion);
  }
}
