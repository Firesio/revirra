import type { Canvas2DSink } from "./canvas-port.js";
import { HEX_RADIUS, ISO_Y_SCALE, elevationHeightPx } from "./renderer-geometry.js";
import type { MapHexCell, StructureView } from "./types.js";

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
  ctx.setFill(intact ? "#14b8a6" : "#64748b");
  ctx.beginPath();
  ctx.arc(cx, cy, 9 * zoom, 0, Math.PI * 2);
  ctx.fill();
  ctx.setStroke(intact ? "#99f6e4" : "#f97316", 2 * zoom);
  ctx.stroke();
  if (!intact && Math.floor(timeMs / 250) % 2 === 0) {
    ctx.setFill("#fb923c");
    ctx.fillRect(cx + 4 * zoom, cy - 8 * zoom, 3 * zoom, 3 * zoom);
  }
}

function drawPoiGlyph(ctx: Canvas2DSink, cell: MapHexCell, cx: number, cy: number, zoom: number, timeMs: number): void {
  const poi = cell.poi;
  if (poi === undefined) return;
  if (poi.kind === "fordable_ruin") {
    ctx.setFill("#94a3b8");
    ctx.fillRect(cx - 12 * zoom, cy - 3 * zoom, 24 * zoom, 5 * zoom);
    ctx.setFill("#475569");
    ctx.fillRect(cx - 9 * zoom, cy + 2 * zoom, 4 * zoom, 5 * zoom);
    ctx.fillRect(cx + 5 * zoom, cy + 2 * zoom, 4 * zoom, 5 * zoom);
  } else if (poi.kind === "bio_vault") {
    drawBioVaultPoi(ctx, poi.intactCryoCore === true, cx, cy, zoom, timeMs);
  } else if (poi.kind === "geothermal_vent") {
    ctx.setFill("rgba(241, 245, 249, 0.72)");
    ctx.beginPath();
    ctx.arc(cx, cy - 10 * zoom, 7 * zoom, 0, Math.PI * 2);
    ctx.fill();
  } else if (poi.kind === "debris_crater") {
    ctx.setStroke("#f59e0b", 1.6 * zoom);
    ctx.beginPath();
    ctx.ellipse(cx, cy, 10 * zoom, 5 * zoom, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawSlagBurner(ctx: Canvas2DSink, cx: number, cy: number, zoom: number, timeMs: number, reducedMotion: boolean): void {
  ctx.setFill("#334155");
  ctx.fillRect(cx - 7 * zoom, cy - 14 * zoom, 14 * zoom, 14 * zoom);
  ctx.setFill("#f97316");
  ctx.fillRect(cx - 4 * zoom, cy - 6 * zoom, 8 * zoom, 4 * zoom);
  const drift = reducedMotion ? 0 : ((timeMs / 900) % 1) * 18 * zoom;
  ctx.setFill("rgba(30, 41, 59, 0.58)");
  ctx.beginPath();
  ctx.arc(cx - 10 * zoom - drift, cy - 20 * zoom, 9 * zoom, 0, Math.PI * 2);
  ctx.arc(cx - 24 * zoom - drift, cy - 24 * zoom, 11 * zoom, 0, Math.PI * 2);
  ctx.fill();
}

function drawWindTurbine(ctx: Canvas2DSink, cx: number, cy: number, zoom: number, timeMs: number, reducedMotion: boolean): void {
  ctx.setStroke("#e2e8f0", 2 * zoom);
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx, cy - 18 * zoom);
  ctx.stroke();
  const angle = reducedMotion ? 0.5 : timeMs / 450;
  for (let i = 0; i < 3; i += 1) {
    const a = angle + (i * Math.PI * 2) / 3;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 18 * zoom);
    ctx.lineTo(cx + Math.cos(a) * 9 * zoom, cy - 18 * zoom + Math.sin(a) * 9 * zoom);
    ctx.stroke();
  }
}

function drawStructureIcon(
  ctx: Canvas2DSink,
  st: StructureView,
  cx: number,
  cy: number,
  zoom: number,
  timeMs: number,
  reducedMotion: boolean,
): void {
  if (st.template === "slag_burner") {
    drawSlagBurner(ctx, cx, cy, zoom, timeMs, reducedMotion);
  } else if (st.template === "wind_turbine") {
    drawWindTurbine(ctx, cx, cy, zoom, timeMs, reducedMotion);
  } else if (st.template === "radio_relay") {
    ctx.setStroke("#38bdf8", 1.6 * zoom);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx, cy - 17 * zoom);
    ctx.stroke();
    const pulse = reducedMotion ? 8 : 6 + ((timeMs / 80) % 10);
    ctx.setStroke("rgba(56, 189, 248, 0.45)", 1.4 * zoom);
    ctx.beginPath();
    ctx.arc(cx, cy - 17 * zoom, pulse * zoom, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    ctx.setFill("#cbd5e1");
    ctx.fillRect(cx - 6 * zoom, cy - 9 * zoom, 12 * zoom, 9 * zoom);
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
  drawPoiGlyph(ctx, cell, cx, cy, zoom, timeMs);
  for (const st of cell.structures) {
    drawStructureIcon(ctx, st, cx + 6 * zoom, cy - 2 * zoom, zoom, timeMs, reducedMotion);
  }
}
