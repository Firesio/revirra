/** Ground: extruded hexes whose texture is turned, mirrored and shaded per cell, with soft edges between biomes. */

import type { Canvas2DSink } from "./canvas-port.js";
import { type CellIndex, cellHash, coordKey, isOpenWater, isRevivedCell } from "./cell-state.js";
import { HEX_RADIUS, ISO_Y_SCALE, elevationHeightPx, type ScreenPoint } from "./renderer-geometry.js";
import { neighborCoordsForEdge } from "./renderer-territory.js";
import { biomeSpriteKey, getSprite } from "./sprite-atlas.js";
import type { MapHexCell } from "./types.js";

interface HexPalette {
  readonly top: string; readonly left: string; readonly right: string; readonly stroke: string;
}

export function hexPalette(cell: MapHexCell): HexPalette {
  if (!cell.explored) return { top: "#0f141b", left: "#090c11", right: "#0c1016", stroke: "#18202c" };
  if (isOpenWater(cell)) return { top: "#103a4c", left: "#09232f", right: "#0d2f3f", stroke: "#235f78" };
  if (cell.fordableRuin) return { top: "#525d69", left: "#303842", right: "#3e4854", stroke: "#8a99a8" };
  if (isRevivedCell(cell)) return { top: "#3fa35c", left: "#1d5c35", right: "#2a7a48", stroke: "#86efac" };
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

export function hexTop(cx: number, cy: number, radius: number): readonly ScreenPoint[] {
  const pts: ScreenPoint[] = [];
  for (let i = 0; i < 6; i += 1) {
    const angle = (Math.PI / 180) * (60 * i - 30);
    pts.push({ x: cx + Math.cos(angle) * radius, y: cy + Math.sin(angle) * radius * ISO_Y_SCALE });
  }
  return pts;
}

export function tracePoly(ctx: Canvas2DSink, pts: readonly ScreenPoint[]): void {
  const first = pts[0]; if (!first) return;
  ctx.beginPath(); ctx.moveTo(first.x, first.y);
  for (let i = 1; i < pts.length; i += 1) { const pt = pts[i]; if (pt) ctx.lineTo(pt.x, pt.y); }
  ctx.closePath();
}

export interface TileVariant {
  readonly rotation: number;
  readonly mirrored: boolean;
  readonly zoom: number;
  readonly u: number;
  readonly v: number;
  /** Below zero darkens the tile, above zero lightens it. */
  readonly shade: number;
}

/** How one cell wears its biome texture. Neighbouring cells never show the same crop. */
export function tileVariant(cell: MapHexCell): TileVariant {
  const { q, r } = cell;
  const drift = Math.sin(q * 0.71 + r * 0.43) * 0.08 + Math.sin(r * 0.93 - q * 0.37) * 0.06;
  return {
    // Waves all run the same way, so water is only mirrored.
    rotation: isOpenWater(cell) ? 0 : cellHash(q, r, 1) * Math.PI * 2,
    mirrored: cellHash(q, r, 2) > 0.5,
    zoom: 2.35 + cellHash(q, r, 3) * 0.75,
    u: cellHash(q, r, 4) - 0.5,
    v: cellHash(q, r, 5) - 0.5,
    shade: drift + (cellHash(q, r, 6) - 0.5) * 0.12 + (isOpenWater(cell) ? 0 : (Math.min(110, cell.elevationM) / 110) * 0.08 - 0.03),
  };
}

const TEXTURE_PX = 256;

/** Fills the current path with a biome texture lying flat on the ground around `(cx, cy)`. */
export function fillGround(ctx: Canvas2DSink, texture: object, variant: TileVariant, cx: number, cy: number, radius: number): void {
  if (!ctx.setPatternFill || !ctx.translate || !ctx.scale || !ctx.rotate) return;
  const k = (radius * variant.zoom) / TEXTURE_PX;
  // The hex reaches `radius / k` texels from the crop's centre; the rest is room to slide inside one image.
  const slack = TEXTURE_PX - (2 * radius) / k;
  ctx.save?.();
  ctx.translate(cx, cy);
  ctx.scale(1, ISO_Y_SCALE);
  ctx.rotate(variant.rotation);
  ctx.scale(variant.mirrored ? -k : k, k);
  ctx.translate(-TEXTURE_PX / 2 - variant.u * slack, -TEXTURE_PX / 2 - variant.v * slack);
  ctx.setPatternFill(texture);
  ctx.fill();
  ctx.restore?.();
}

function shadeCurrentPath(ctx: Canvas2DSink, cell: MapHexCell, shade: number): void {
  ctx.setFill(shade < 0 ? `rgba(8, 6, 10, ${(-shade * 1.5).toFixed(3)})` : `rgba(255, 236, 205, ${shade.toFixed(3)})`);
  ctx.fill();
  if (isRevivedCell(cell)) { ctx.setFill("rgba(132, 224, 92, 0.34)"); ctx.fill(); }
  else if (cell.soilHealth >= 0.45) { ctx.setFill("rgba(74, 200, 104, 0.2)"); ctx.fill(); }
}

/** Fills an already traced hex top; false when the texture has not loaded yet. */
export function fillTexturedCell(ctx: Canvas2DSink, cell: MapHexCell, cx: number, cy: number, radius: number): boolean {
  const texture = getSprite(biomeSpriteKey(cell));
  if (!texture || !ctx.rotate) return false;
  const variant = tileVariant(cell);
  fillGround(ctx, texture, variant, cx, cy, radius);
  shadeCurrentPath(ctx, cell, variant.shade);
  return true;
}

const BLEND_STEPS = 5;

/** A ragged strip of the neighbour's ground reaching in over one edge. */
function blendStrip(cell: MapHexCell, edge: number, a: ScreenPoint, b: ScreenPoint, cx: number, cy: number): readonly ScreenPoint[] {
  const pts: ScreenPoint[] = [a, b];
  for (let i = BLEND_STEPS; i >= 0; i -= 1) {
    const t = i / BLEND_STEPS;
    const depth = i === 0 || i === BLEND_STEPS ? 0.05 : 0.12 + cellHash(cell.q, cell.r, 20 + edge * 7 + i) * 0.24;
    const x = a.x + (b.x - a.x) * t; const y = a.y + (b.y - a.y) * t;
    pts.push({ x: x + (cx - x) * depth, y: y + (cy - y) * depth });
  }
  return pts;
}

function drawBiomeEdges(ctx: Canvas2DSink, cell: MapHexCell, top: readonly ScreenPoint[], cx: number, cy: number, radius: number, index: CellIndex): void {
  const own = biomeSpriteKey(cell);
  for (let edge = 0; edge < 6; edge += 1) {
    const [nq, nr] = neighborCoordsForEdge(cell.q, cell.r, edge);
    const neighbor = index.get(coordKey(nq, nr));
    const a = top[edge]; const b = top[(edge + 1) % 6];
    if (!neighbor?.explored || !a || !b || biomeSpriteKey(neighbor) === own) continue;
    if (isOpenWater(cell)) {
      ctx.setStroke("rgba(207, 238, 240, 0.5)", Math.max(1, radius * 0.045));
      ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      continue;
    }
    const texture = isOpenWater(neighbor) ? null : getSprite(biomeSpriteKey(neighbor));
    if (!texture) continue;
    ctx.save?.(); ctx.setAlpha?.(0.72);
    tracePoly(ctx, blendStrip(cell, edge, a, b, cx, cy));
    fillGround(ctx, texture, tileVariant(neighbor), cx, cy, radius);
    ctx.restore?.();
  }
}

function drawSides(ctx: Canvas2DSink, top: readonly ScreenPoint[], drop: number, pal: HexPalette): void {
  const [, t1, t2, t3] = top;
  if (!t1 || !t2 || !t3) return;
  const down = (p: ScreenPoint): ScreenPoint => ({ x: p.x, y: p.y + drop });
  tracePoly(ctx, [t2, t3, down(t3), down(t2)]); ctx.setFill(pal.left); ctx.fill();
  tracePoly(ctx, [t1, t2, down(t2), down(t1)]); ctx.setFill(pal.right); ctx.fill();
}

function drawWave(ctx: Canvas2DSink, cx: number, cy: number, zoom: number, timeMs: number): void {
  const wave = Math.sin(timeMs / 900 + cx * 0.03) * 4 * zoom;
  ctx.setStroke("rgba(125, 211, 252, 0.25)", 1.1);
  ctx.beginPath(); ctx.moveTo(cx - 12 * zoom + wave, cy); ctx.lineTo(cx + 8 * zoom + wave, cy); ctx.stroke();
}

export function drawHexGround(
  ctx: Canvas2DSink, cell: MapHexCell, cx: number, cy: number, zoom: number,
  timeMs: number, reducedMotion: boolean, index: CellIndex,
): void {
  const radius = HEX_RADIUS * zoom;
  const height = elevationHeightPx(cell) * zoom;
  const topY = cy - height;
  const pal = hexPalette(cell);
  const top = hexTop(cx, topY, radius);
  drawSides(ctx, top, height, pal);
  tracePoly(ctx, top);
  if (!cell.explored) {
    ctx.setFill(pal.top); ctx.fill();
    ctx.setStroke(pal.stroke, 0.7); ctx.stroke();
    return;
  }
  if (!fillTexturedCell(ctx, cell, cx, topY, radius)) { ctx.setFill(pal.top); ctx.fill(); }
  drawBiomeEdges(ctx, cell, top, cx, topY, radius, index);
  tracePoly(ctx, top);
  if (isRevivedCell(cell)) ctx.setStroke("rgba(163, 240, 140, 0.55)", 1.4);
  else ctx.setStroke("rgba(255, 255, 255, 0.09)", 0.8);
  ctx.stroke();
  if (isOpenWater(cell) && !reducedMotion) drawWave(ctx, cx, topY, zoom, timeMs);
}

export function drawHexHighlight(ctx: Canvas2DSink, cell: MapHexCell, cx: number, cy: number, zoom: number): void {
  tracePoly(ctx, hexTop(cx, cy - elevationHeightPx(cell) * zoom, HEX_RADIUS * zoom));
  ctx.setFill("rgba(253, 224, 71, 0.1)"); ctx.fill();
  ctx.setStroke("#fde047", 2.4); ctx.stroke();
}
