import type { Canvas2DSink } from "./canvas-port.js";
import { drawRegionalFogOverlay } from "./renderer-fog.js";
import { axialToWorld, type CameraState, HEX_RADIUS, ISO_Y_SCALE, worldToScreen } from "./renderer-geometry.js";
import { hexPalette } from "./renderer-hex.js";
import { biomeSpriteKey, getSprite, poiSpriteKey, structureSpriteKey, unitSpriteKey } from "./sprite-atlas.js";
import type { MapHexCell, SectorBootstrap, StructureView, UnitView } from "./types.js";
import { drawOverheadStatusEmblem, formatRegionalJobShort, highestSquadEmblem, pickSquadLead, resolveUnitStatusEmblem, type UnitStatusEmblem } from "./unit-status-badge.js";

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
  ctx.setStroke("rgba(45, 212, 191, 0.24)", 0.9); ctx.stroke();
}

function drawRegionalPoiAndStructures(ctx: Canvas2DSink, state: SectorBootstrap, camera: CameraState, width: number, height: number, showLabels: boolean): void {
  for (const c of state.cells) {
    if (!c.explored || (!c.poi && c.structures.length === 0)) continue;
    const p = worldToScreen(axialToWorld(c.q, c.r).x, axialToWorld(c.q, c.r).y, camera, width, height);
    if (c.poi) {
      const key = poiSpriteKey(c.poi.kind);
      const img = key ? getSprite(key) : null;
      if (img && ctx.drawCanvasImage) ctx.drawCanvasImage(img, p.x - 13, p.y - 17, 26, 26);
      else { ctx.setFill(c.poi.kind === "bio_vault" ? "#2dd4bf" : "#f59e0b"); ctx.beginPath(); ctx.arc(p.x, p.y, 6, 0, Math.PI * 2); ctx.fill(); }
      if (showLabels && c.poi.kind === "bio_vault") drawMiniTag(ctx, p.x, p.y - 22, "❄ BIO-VAULT", "#2dd4bf");
    }
    const first = c.structures[0];
    if (first) {
      const ring = first.status === "OPERATIONAL" ? "#4ade80" : first.status === "IN_PROGRESS" ? "#fbbf24" : "#f87171";
      ctx.setFill("rgba(7, 11, 17, 0.85)"); ctx.beginPath(); ctx.arc(p.x + 14, p.y - 4, 15, 0, Math.PI * 2); ctx.fill();
      ctx.setStroke(ring, 2); ctx.stroke();
      const sImg = getSprite(structureSpriteKey(first.template));
      if (sImg && ctx.drawCanvasImage) ctx.drawCanvasImage(sImg, p.x, p.y - 18, 28, 28);
      if (showLabels) drawMiniTag(ctx, p.x + 14, p.y - 24, MINI_STRUCT_TAG[first.template], ring);
    }
  }
}

function drawMiniTag(ctx: Canvas2DSink, x: number, y: number, text: string, color: string): void {
  ctx.setFont("bold 8.5px ui-sans-serif, system-ui, sans-serif");
  const tw = ctx.measureTextWidth(text);
  ctx.setFill("rgba(7, 11, 17, 0.9)");
  ctx.beginPath(); ctx.roundRect(x - tw / 2 - 4, y - 6, tw + 8, 13, 3); ctx.fill();
  ctx.setStroke(color, 0.8); ctx.stroke();
  ctx.setFill(color); ctx.fillText(text, x - tw / 2, y + 3.2);
}

function drawCalloutCard(ctx: Canvas2DSink, sx: number, sy: number, lx: number, ly: number, title: string, sub: string, border: string, subColor: string): void {
  ctx.setStroke("rgba(148, 163, 184, 0.55)", 1.1);
  ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(lx, ly); ctx.stroke();
  ctx.setFont("bold 9.5px ui-monospace, SFMono-Regular, monospace");
  const w1 = ctx.measureTextWidth(title);
  ctx.setFont("600 9px ui-sans-serif, system-ui, sans-serif");
  const w2 = ctx.measureTextWidth(sub);
  const bw = Math.max(w1, w2) + 12; const bh = 27;
  ctx.setFill("rgba(7, 10, 15, 0.94)");
  ctx.beginPath(); ctx.roundRect(lx - bw / 2, ly - bh / 2, bw, bh, 5); ctx.fill();
  ctx.setStroke(border, 1.1); ctx.stroke();
  ctx.setFont("bold 9.5px ui-monospace, SFMono-Regular, monospace");
  ctx.setFill("#f8fafc"); ctx.fillText(title, lx - w1 / 2, ly - 2);
  ctx.setFont("600 9px ui-sans-serif, system-ui, sans-serif");
  ctx.setFill(subColor); ctx.fillText(sub, lx - w2 / 2, ly + 9.5);
}

function squadSummaryLine(group: readonly UnitView[]): { readonly text: string; readonly color: string; readonly border: string } {
  const awake = group.filter((u) => u.belief?.status === "AWAKENED").length;
  const active = group.filter((u) => u.activeTask !== "idle").length;
  const idle = group.length - active;
  if (awake > 0) return { text: `! ${String(awake)} AWAKENED · ${String(active)} ACTIVE`, color: "#fca5a5", border: "#ef4444" };
  if (active > 0) return { text: `${String(active)} ACTIVE · ${String(idle)} IDLE`, color: "#5eead4", border: "#2dd4bf" };
  return { text: `${String(idle)} IDLE`, color: "#94a3b8", border: "#2dd4bf" };
}

function drawGroupBeacon(ctx: Canvas2DSink, group: readonly UnitView[], lead: UnitView, emblem: UnitStatusEmblem | null, px: number, py: number, timeMs: number, reducedMotion: boolean, showLabels: boolean): void {
  const stacked = group.length >= 2;
  const rad = stacked ? 16 : 14;
  const pulse = reducedMotion ? rad + 5 : rad + 3 + ((timeMs / 90) % 8);
  const border = emblem?.alertBanner ? emblem.border : lead.accentColor;
  ctx.setStroke(border, 1.3); ctx.beginPath(); ctx.arc(px, py, pulse, 0, Math.PI * 2); ctx.stroke();
  ctx.setFill("rgba(7, 10, 15, 0.94)"); ctx.beginPath(); ctx.arc(px, py, rad, 0, Math.PI * 2); ctx.fill();
  ctx.setStroke(stacked ? "#2dd4bf" : lead.accentColor, 2); ctx.stroke();
  const sprite = getSprite(unitSpriteKey(lead.loadout));
  if (sprite && ctx.drawCanvasImage) ctx.drawCanvasImage(sprite, px - (rad - 2), py - (rad - 2), (rad - 2) * 2, (rad - 2) * 2);
  if (stacked) drawMiniTag(ctx, px + rad - 1, py + rad - 2, `×${String(group.length)}`, "#2dd4bf");
  if (emblem) drawOverheadStatusEmblem(ctx, emblem, px + rad - 2, py - rad + 2, 8.5, timeMs, reducedMotion);
  if (!showLabels) return;
  if (stacked) {
    const sum = squadSummaryLine(group);
    drawCalloutCard(ctx, px, py, px + 102, py - 16, `×${String(group.length)} SQUAD`, sum.text, sum.border, sum.color);
  } else {
    drawCalloutCard(ctx, px, py, px, py + 34, lead.callsign, formatRegionalJobShort(lead), border, emblem?.alertBanner ? emblem.border : lead.activeTask !== "idle" ? "#5eead4" : "#94a3b8");
  }
}

function drawUnitPins(ctx: Canvas2DSink, units: readonly UnitView[], camera: CameraState, width: number, height: number, timeMs: number, reducedMotion: boolean, showLabels: boolean): void {
  const groups = new Map<string, UnitView[]>();
  for (const u of units) { const list = groups.get(u.h3Index) ?? []; list.push(u); groups.set(u.h3Index, list); }
  for (const group of groups.values()) {
    const lead = pickSquadLead(group, null);
    const s = worldToScreen(axialToWorld(lead.q, lead.r).x, axialToWorld(lead.q, lead.r).y, camera, width, height);
    const emblem = group.length >= 2 ? highestSquadEmblem(group) : resolveUnitStatusEmblem(lead);
    drawGroupBeacon(ctx, group, lead, emblem, s.x, s.y, timeMs, reducedMotion, showLabels);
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
}

export function renderRegionalLayer(
  ctx: Canvas2DSink, state: SectorBootstrap, camera: CameraState, width: number, height: number,
  timeMs: number, reducedMotion: boolean, showLabels = true,
): void {
  for (const c of state.cells) drawHexTileFlat(ctx, c, camera, width, height);
  drawRegionalFogOverlay(ctx, state, camera, width, height, timeMs, reducedMotion);
  drawNetworkArcs(ctx, state, camera, width, height);
  drawRegionalPoiAndStructures(ctx, state, camera, width, height, showLabels);
  drawUnitPins(ctx, state.units, camera, width, height, timeMs, reducedMotion, showLabels);
}
