import type { Canvas2DSink } from "./canvas-port.js";
import { drawRegionalFogOverlay } from "./renderer-fog.js";
import { axialToWorld, type CameraState, HEX_RADIUS, ISO_Y_SCALE, worldToScreen } from "./renderer-geometry.js";
import { hexPalette } from "./renderer-hex.js";
import { biomeSpriteKey, getSprite } from "./sprite-atlas.js";
import type { MapHexCell, SectorBootstrap, UnitView } from "./types.js";

const LABEL_ANCHORS: readonly (readonly [number, number])[] = [
  [-58, -26], [58, -26], [-58, 24], [58, 24], [0, -40], [0, 38],
];

function drawHexTileFlat(ctx: Canvas2DSink, c: MapHexCell, camera: CameraState, width: number, height: number): void {
  const p = axialToWorld(c.q, c.r);
  const s = worldToScreen(p.x, p.y, camera, width, height);
  const r = HEX_RADIUS * camera.zoom * 1.04;
  if (s.x < -r * 2 || s.x > width + r * 2 || s.y < -r * 2 || s.y > height + r * 2) return;
  const pal = hexPalette(c);
  ctx.beginPath();
  for (let i = 0; i < 6; i += 1) {
    const a = (Math.PI / 180) * (60 * i - 30);
    const vx = s.x + Math.cos(a) * r;
    const vy = s.y + Math.sin(a) * r * ISO_Y_SCALE;
    if (i === 0) ctx.moveTo(vx, vy); else ctx.lineTo(vx, vy);
  }
  ctx.closePath();
  if (!c.explored) {
    ctx.setFill("#0c1016");
    ctx.fill();
    return;
  }
  const tex = getSprite(biomeSpriteKey(c));
  if (tex && ctx.drawCanvasImage && ctx.clip) {
    ctx.save?.(); ctx.clip();
    ctx.drawCanvasImage(tex, s.x - r, s.y - r * ISO_Y_SCALE, r * 2, r * 2 * ISO_Y_SCALE);
    ctx.restore?.();
  } else {
    ctx.setFill(pal.top); ctx.fill();
  }
  ctx.setStroke("rgba(45, 212, 191, 0.24)", 0.9); ctx.stroke();
  if (c.poi) {
    ctx.setFill(c.poi.kind === "bio_vault" ? "#2dd4bf" : c.poi.kind === "geothermal_vent" ? "#f97316" : c.poi.kind === "clean_spring" ? "#38bdf8" : "#f59e0b");
    ctx.beginPath(); ctx.arc(s.x, s.y, Math.max(2.6, (c.poi.kind === "bio_vault" ? 7.2 : 5) * camera.zoom * 1.3), 0, Math.PI * 2); ctx.fill();
  }
}

function drawRegionalUnitLabel(ctx: Canvas2DSink, u: UnitView, sx: number, sy: number, idx: number, count: number): void {
  const anchor = count > 1 ? LABEL_ANCHORS[idx % LABEL_ANCHORS.length] ?? [0, 22] : [0, 20];
  const lx = sx + anchor[0]; const ly = sy + anchor[1];
  ctx.setStroke("rgba(148, 163, 184, 0.55)", 1);
  ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(lx, ly); ctx.stroke();
  ctx.setFont("bold 9.5px ui-monospace, SFMono-Regular, monospace");
  const tw = ctx.measureTextWidth(u.callsign);
  ctx.setFill("rgba(7, 10, 15, 0.92)");
  ctx.beginPath(); ctx.roundRect(lx - tw / 2 - 4, ly - 7, tw + 8, 14, 3); ctx.fill();
  ctx.setStroke(u.accentColor, 0.9); ctx.stroke();
  ctx.setFill("#f8fafc"); ctx.fillText(u.callsign, lx - tw / 2, ly + 3);
}

function drawUnitPins(ctx: Canvas2DSink, units: readonly UnitView[], camera: CameraState, width: number, height: number, timeMs: number, reducedMotion: boolean, showLabels: boolean): void {
  const pulse = reducedMotion ? 11 : 9 + ((timeMs / 90) % 9);
  for (let i = 0; i < units.length; i += 1) {
    const u = units[i]; if (!u) continue;
    const w = axialToWorld(u.q, u.r);
    const s = worldToScreen(w.x, w.y, camera, width, height);
    const ox = units.length > 1 ? ((i % 2) * 2 - 1) * 7 : 0;
    const oy = units.length > 1 ? (Math.floor(i / 2) * 2 - 1) * 6 : 0;
    ctx.setStroke(u.accentColor, 1.5);
    ctx.beginPath(); ctx.arc(s.x + ox, s.y + oy, pulse, 0, Math.PI * 2); ctx.stroke();
    ctx.setFill(u.accentColor);
    ctx.beginPath(); ctx.arc(s.x + ox, s.y + oy, 5.2, 0, Math.PI * 2); ctx.fill();
    ctx.setStroke("#020617", 1.5); ctx.stroke();
    if (showLabels) drawRegionalUnitLabel(ctx, u, s.x + ox, s.y + oy, i, units.length);
  }
}

function drawNetworkArcs(ctx: Canvas2DSink, state: SectorBootstrap, camera: CameraState, width: number, height: number): void {
  const byUnit = state.units.map((u) => worldToScreen(axialToWorld(u.q, u.r).x, axialToWorld(u.q, u.r).y, camera, width, height));
  ctx.setStroke("rgba(45, 212, 191, 0.32)", 1.3);
  ctx.setLineDash?.([4, 6]);
  for (let i = 0; i < byUnit.length; i += 1) {
    const a = byUnit[i]; const b = byUnit[(i + 1) % byUnit.length];
    if (!a || !b || byUnit.length < 2) continue;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  ctx.setLineDash?.([]);
  for (const c of state.cells) {
    if (c.structures.length === 0) continue;
    const p = worldToScreen(axialToWorld(c.q, c.r).x, axialToWorld(c.q, c.r).y, camera, width, height);
    ctx.setFill("rgba(245, 158, 11, 0.2)");
    ctx.beginPath(); ctx.arc(p.x, p.y, 24, 0, Math.PI * 2); ctx.fill();
    ctx.setFill("#f59e0b"); ctx.fillRect(p.x - 3, p.y - 3, 6, 6);
  }
}

export function renderRegionalLayer(
  ctx: Canvas2DSink,
  state: SectorBootstrap,
  camera: CameraState,
  width: number,
  height: number,
  timeMs: number,
  reducedMotion: boolean,
  showLabels = true,
): void {
  for (const c of state.cells) drawHexTileFlat(ctx, c, camera, width, height);
  drawRegionalFogOverlay(ctx, state, camera, width, height, timeMs, reducedMotion);
  drawNetworkArcs(ctx, state, camera, width, height);
  drawUnitPins(ctx, state.units, camera, width, height, timeMs, reducedMotion, showLabels);
  if (width >= 900) {
    ctx.setFont("bold 10.5px ui-monospace, SFMono-Regular, monospace");
    ctx.setFill("rgba(245, 158, 11, 0.72)");
    ctx.fillText("WATERSHED SCAN · CLICK EXPLORED SITE OR UNIT TO ZOOM IN", 18, height - 108);
  }
}
