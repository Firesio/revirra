import type { Canvas2DSink } from "./canvas-port.js";
import { axialToWorld, type CameraState, HEX_RADIUS, ISO_Y_SCALE, worldToScreen } from "./renderer-geometry.js";
import { hexPalette } from "./renderer-hex.js";
import type { MapHexCell, SectorBootstrap, UnitView } from "./types.js";

function drawHexTileFlat(ctx: Canvas2DSink, c: MapHexCell, camera: CameraState, width: number, height: number): void {
  const p = axialToWorld(c.q, c.r);
  const s = worldToScreen(p.x, p.y, camera, width, height);
  const r = HEX_RADIUS * camera.zoom * 1.03;
  if (s.x < -r * 2 || s.x > width + r * 2 || s.y < -r * 2 || s.y > height + r * 2) return;
  const pal = hexPalette(c);
  ctx.beginPath();
  for (let i = 0; i < 6; i += 1) {
    const a = (Math.PI / 180) * (60 * i - 30);
    const vx = s.x + Math.cos(a) * r;
    const vy = s.y + Math.sin(a) * r * ISO_Y_SCALE;
    if (i === 0) ctx.moveTo(vx, vy);
    else ctx.lineTo(vx, vy);
  }
  ctx.closePath();
  ctx.setFill(pal.top);
  ctx.fill();
  ctx.setStroke(c.explored ? "rgba(255,255,255,0.09)" : "rgba(148,163,184,0.14)", 0.8);
  ctx.stroke();
  if (c.poi) {
    ctx.setFill(c.poi.kind === "bio_vault" ? "#2dd4bf" : c.poi.kind === "geothermal_vent" ? "#f97316" : c.poi.kind === "clean_spring" ? "#38bdf8" : "#facc15");
    ctx.beginPath();
    ctx.arc(s.x, s.y, Math.max(2.5, (c.poi.kind === "bio_vault" ? 7 : 5) * camera.zoom * 1.25), 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawUnitPins(ctx: Canvas2DSink, units: readonly UnitView[], camera: CameraState, width: number, height: number, timeMs: number, reducedMotion: boolean): void {
  const pulse = reducedMotion ? 11 : 9 + ((timeMs / 90) % 9);
  for (let i = 0; i < units.length; i += 1) {
    const u = units[i];
    if (!u) continue;
    const w = axialToWorld(u.q, u.r);
    const s = worldToScreen(w.x, w.y, camera, width, height);
    const ox = ((i % 3) - 1) * (units.length > 1 ? 10 : 0);
    const oy = Math.floor(i / 3) * 8;
    ctx.setStroke(u.accentColor, 1.5);
    ctx.beginPath();
    ctx.arc(s.x + ox, s.y + oy, pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setFill(u.accentColor);
    ctx.beginPath();
    ctx.arc(s.x + ox, s.y + oy, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.setStroke("#020617", 1.5);
    ctx.stroke();
    ctx.setFont("bold 10px ui-sans-serif, system-ui, sans-serif");
    const tw = ctx.measureTextWidth(u.callsign);
    ctx.setFill("rgba(7, 17, 29, 0.85)");
    ctx.beginPath();
    ctx.roundRect(s.x + ox - tw / 2 - 4, s.y + oy + 8, tw + 8, 14, 4);
    ctx.fill();
    ctx.setFill("#f8fafc");
    ctx.fillText(u.callsign, s.x + ox - tw / 2, s.y + oy + 18.5);
  }
}

function drawNetworkArcs(ctx: Canvas2DSink, state: SectorBootstrap, camera: CameraState, width: number, height: number): void {
  const byUnit = state.units.map((u) => worldToScreen(axialToWorld(u.q, u.r).x, axialToWorld(u.q, u.r).y, camera, width, height));
  ctx.setStroke("rgba(56, 189, 248, 0.28)", 1.3);
  ctx.setLineDash?.([4, 6]);
  for (let i = 0; i < byUnit.length; i += 1) {
    const a = byUnit[i];
    const b = byUnit[(i + 1) % byUnit.length];
    if (!a || !b || byUnit.length < 2) continue;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  ctx.setLineDash?.([]);
  for (const c of state.cells) {
    if (c.structures.length === 0) continue;
    const p = worldToScreen(axialToWorld(c.q, c.r).x, axialToWorld(c.q, c.r).y, camera, width, height);
    ctx.setFill("rgba(250, 204, 21, 0.16)");
    ctx.beginPath();
    ctx.arc(p.x, p.y, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.setFill("#facc15");
    ctx.fillRect(p.x - 3, p.y - 3, 6, 6);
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
): void {
  for (const c of state.cells) {
    drawHexTileFlat(ctx, c, camera, width, height);
  }
  drawNetworkArcs(ctx, state, camera, width, height);
  drawUnitPins(ctx, state.units, camera, width, height, timeMs, reducedMotion);
  ctx.setFont("bold 11px ui-monospace, SFMono-Regular, monospace");
  ctx.setFill("rgba(148, 163, 184, 0.78)");
  ctx.fillText("REGIONAL WATERSHED · CLICK ANY HEX OR UNIT TO ZOOM IN", 18, height - 92);
}
