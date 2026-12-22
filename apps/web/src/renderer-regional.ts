import type { Canvas2DSink } from "./canvas-port.js";
import { drawRegionalFogOverlay } from "./renderer-fog.js";
import { axialToWorld, type CameraState, HEX_RADIUS, ISO_Y_SCALE, worldToScreen } from "./renderer-geometry.js";
import { hexPalette } from "./renderer-hex.js";
import { drawOuterHorizonFog, drawOuterHorizonHexes } from "./renderer-horizon.js";
import { drawTerritoryOverlay } from "./renderer-territory.js";
import { biomeSpriteKey, getSprite, poiSpriteKey, structureSpriteKey, unitSpriteKey } from "./sprite-atlas.js";
import type { MapHexCell, SectorBootstrap, StructureView, UnitView } from "./types.js";
import { drawOverheadStatusEmblem, formatRegionalJobShort, resolveUnitStatusEmblem } from "./unit-status-badge.js";

const MINI_STRUCT_TAG: Readonly<Record<StructureView["template"], string>> = {
  solar_pad: "⚡ SOLAR", storage_depot: "📦 DEPOT", shelter_repair_bay: "🛡 SHELTER", wind_turbine: "💨 WIND",
  battery_bank: "🔋 BATT", seed_bed: "🌱 SEED", soil_neutralizer: "🧪 SOIL", water_condenser: "💧 WATER",
  radio_relay: "📡 RELAY", geothermal_tap: "♨ GEO", sensor_mast: "📶 SENSOR", slag_burner: "🔥 SLAG",
};

function drawHexTileFlat(ctx: Canvas2DSink, c: MapHexCell, camera: CameraState, width: number, height: number): void {
  const p = axialToWorld(c.q, c.r);
  const s = worldToScreen(p.x, p.y, camera, width, height);
  const r = HEX_RADIUS * camera.zoom * 1.04;
  if (s.x < -r * 2 || s.x > width + r * 2 || s.y < -r * 2 || s.y > height + r * 2) return;
  const pal = hexPalette(c);
  ctx.beginPath();
  for (let i = 0; i < 6; i += 1) {
    const a = (Math.PI / 180) * (60 * i - 30);
    const vx = s.x + Math.cos(a) * r; const vy = s.y + Math.sin(a) * r * ISO_Y_SCALE;
    if (i === 0) ctx.moveTo(vx, vy); else ctx.lineTo(vx, vy);
  }
  ctx.closePath();
  if (!c.explored) { ctx.setFill("#0c1016"); ctx.fill(); return; }
  const tex = getSprite(biomeSpriteKey(c));
  if (tex && ctx.drawCanvasImage && ctx.clip) {
    ctx.save?.(); ctx.clip();
    ctx.drawCanvasImage(tex, s.x - r, s.y - r * ISO_Y_SCALE, r * 2, r * 2 * ISO_Y_SCALE);
    ctx.restore?.();
  } else {
    ctx.setFill(pal.top); ctx.fill();
  }
  ctx.setStroke("rgba(45, 212, 191, 0.22)", 0.8); ctx.stroke();
}

function drawMiniTag(ctx: Canvas2DSink, x: number, y: number, text: string, color: string): void {
  ctx.setFont("bold 8.5px ui-sans-serif, system-ui, sans-serif");
  const tw = ctx.measureTextWidth(text);
  ctx.setFill("rgba(7, 11, 17, 0.9)");
  ctx.beginPath(); ctx.roundRect(x - tw / 2 - 4, y - 6, tw + 8, 13, 3); ctx.fill();
  ctx.setStroke(color, 0.8); ctx.stroke();
  ctx.setFill(color); ctx.fillText(text, x - tw / 2, y + 3.2);
}

function drawRegionalPoiAndStructures(ctx: Canvas2DSink, state: SectorBootstrap, camera: CameraState, width: number, height: number, showLabels: boolean): void {
  for (const c of state.cells) {
    if (!c.explored || (!c.poi && c.structures.length === 0)) continue;
    const p = worldToScreen(axialToWorld(c.q, c.r).x, axialToWorld(c.q, c.r).y, camera, width, height);
    if (c.poi) {
      const key = poiSpriteKey(c.poi.kind);
      const img = key ? getSprite(key) : null;
      if (img && ctx.drawCanvasImage) ctx.drawCanvasImage(img, p.x - 11, p.y - 15, 22, 22);
      else { ctx.setFill(c.poi.kind === "bio_vault" ? "#2dd4bf" : "#f59e0b"); ctx.beginPath(); ctx.arc(p.x, p.y, 5, 0, Math.PI * 2); ctx.fill(); }
      if (showLabels && c.poi.kind === "bio_vault") drawMiniTag(ctx, p.x - 12, p.y - 22, "❄ BIO-VAULT", "#2dd4bf");
    }
    const first = c.structures[0];
    if (first) {
      const ring = first.status === "OPERATIONAL" ? "#4ade80" : first.status === "IN_PROGRESS" ? "#fbbf24" : "#f87171";
      ctx.setFill("rgba(7, 11, 17, 0.86)"); ctx.beginPath(); ctx.arc(p.x + 12, p.y - 4, 12, 0, Math.PI * 2); ctx.fill();
      ctx.setStroke(ring, 1.8); ctx.stroke();
      const sImg = getSprite(structureSpriteKey(first.template));
      if (sImg && ctx.drawCanvasImage) ctx.drawCanvasImage(sImg, p.x + 1, p.y - 15, 22, 22);
      if (showLabels) drawMiniTag(ctx, p.x + 28, p.y - 22, MINI_STRUCT_TAG[first.template], ring);
    }
  }
}

function drawUnitPins(ctx: Canvas2DSink, units: readonly UnitView[], camera: CameraState, width: number, height: number, timeMs: number, reducedMotion: boolean, showLabels: boolean): void {
  const byHex = new Map<string, UnitView[]>();
  for (const u of units) { const l = byHex.get(u.h3Index) ?? []; l.push(u); byHex.set(u.h3Index, l); }
  for (const group of byHex.values()) {
    for (let i = 0; i < group.length; i += 1) {
      const u = group[i]; if (!u) continue;
      const s = worldToScreen(axialToWorld(u.q, u.r).x, axialToWorld(u.q, u.r).y, camera, width, height);
      const spread = group.length > 1 ? 16 : 0;
      const angle = (i * Math.PI * 2) / group.length - Math.PI / 4;
      const px = s.x + Math.cos(angle) * spread;
      const py = s.y + Math.sin(angle) * spread * 0.72 + (group.length > 1 ? 10 : 0);
      const emblem = resolveUnitStatusEmblem(u);
      ctx.setFill("rgba(7, 10, 15, 0.94)");
      ctx.beginPath(); ctx.arc(px, py, 11, 0, Math.PI * 2); ctx.fill();
      ctx.setStroke(emblem?.alertBanner ? emblem.border : u.accentColor, 1.9); ctx.stroke();
      const sprite = getSprite(unitSpriteKey(u.loadout));
      if (sprite && ctx.drawCanvasImage) ctx.drawCanvasImage(sprite, px - 9, py - 9, 18, 18);
      if (emblem) drawOverheadStatusEmblem(ctx, emblem, px + 9, py - 9, 7, timeMs, reducedMotion);
      if (showLabels && (group.length === 1 || u.activeTask !== "idle" || emblem?.alertBanner)) {
        drawMiniTag(ctx, px, py + 20, `${u.callsign} · ${formatRegionalJobShort(u)}`, emblem?.alertBanner ? emblem.border : u.accentColor);
      }
    }
  }
}

function drawNetworkArcs(ctx: Canvas2DSink, state: SectorBootstrap, camera: CameraState, width: number, height: number): void {
  const byUnit = state.units.map((u) => worldToScreen(axialToWorld(u.q, u.r).x, axialToWorld(u.q, u.r).y, camera, width, height));
  ctx.setStroke("rgba(45, 212, 191, 0.28)", 1.2);
  ctx.setLineDash?.([4, 6]);
  for (let i = 0; i < byUnit.length; i += 1) {
    const a = byUnit[i]; const b = byUnit[(i + 1) % byUnit.length];
    if (!a || !b || byUnit.length < 2) continue;
    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
  }
  ctx.setLineDash?.([]);
}

export function renderRegionalLayer(
  ctx: Canvas2DSink, state: SectorBootstrap, camera: CameraState, width: number, height: number,
  timeMs: number, reducedMotion: boolean, showLabels = true, showTerritory = true,
): void {
  drawOuterHorizonHexes(ctx, state.cells, camera, width, height, false);
  for (const c of state.cells) drawHexTileFlat(ctx, c, camera, width, height);
  drawTerritoryOverlay(ctx, state.cells, camera, width, height, { tactical: false, showTerritory });
  drawRegionalFogOverlay(ctx, state, camera, width, height, timeMs, reducedMotion);
  drawOuterHorizonFog(ctx, state.cells, camera, width, height, timeMs, reducedMotion, false);
  drawNetworkArcs(ctx, state, camera, width, height);
  drawRegionalPoiAndStructures(ctx, state, camera, width, height, showLabels);
  drawUnitPins(ctx, state.units, camera, width, height, timeMs, reducedMotion, showLabels);
}
