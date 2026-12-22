import type { Canvas2DSink } from "./canvas-port.js";
import { EARTH_CONTINENTS, equirectToScreen } from "./planet-data.js";
import { drawResolvedLabels, type FloatingLabelItem } from "./renderer-labels.js";
import { getSprite } from "./sprite-atlas.js";
import type { PlanetOverview, PlanetSeedhead } from "./types.js";

function drawStars(ctx: Canvas2DSink, width: number, height: number, timeMs: number): void {
  for (let i = 0; i < 84; i += 1) {
    const sx = ((i * 197 + 31) % 997) / 997 * width;
    const sy = ((i * 389 + 73) % 991) / 991 * height;
    const alpha = 0.2 + 0.4 * Math.abs(Math.sin(timeMs / 1800 + i * 1.3));
    ctx.setFill(`rgba(226, 232, 240, ${alpha.toFixed(2)})`);
    ctx.fillRect(sx, sy, i % 9 === 0 ? 2 : 1.2, i % 9 === 0 ? 2 : 1.2);
  }
}

function drawGridLines(ctx: Canvas2DSink, mapX: number, mapY: number, mapW: number, mapH: number): void {
  ctx.setStroke("rgba(45, 212, 191, 0.13)", 1);
  for (let i = 1; i < 6; i += 1) {
    const y = mapY + (mapH * i) / 6;
    ctx.beginPath(); ctx.moveTo(mapX, y); ctx.lineTo(mapX + mapW, y); ctx.stroke();
  }
  for (let i = 1; i < 12; i += 1) {
    const x = mapX + (mapW * i) / 12;
    ctx.beginPath(); ctx.moveTo(x, mapY); ctx.lineTo(x, mapY + mapH); ctx.stroke();
  }
}

function drawVectorContinents(ctx: Canvas2DSink, width: number, height: number): void {
  for (const poly of EARTH_CONTINENTS) {
    const first = poly[0]; if (!first) continue;
    ctx.beginPath();
    const p0 = equirectToScreen(first[0], first[1], width, height);
    ctx.moveTo(p0.x, p0.y);
    for (let i = 1; i < poly.length; i += 1) {
      const ll = poly[i]; if (!ll) continue;
      const p = equirectToScreen(ll[0], ll[1], width, height);
      ctx.lineTo(p.x, p.y);
    }
    ctx.closePath();
    ctx.setFill("#453123");
    ctx.fill();
    ctx.setStroke("rgba(245, 158, 11, 0.4)", 1.2);
    ctx.stroke();
  }
}

function drawBeacon(ctx: Canvas2DSink, s: PlanetSeedhead, width: number, height: number, timeMs: number, reducedMotion: boolean, hoveredId: string | null): void {
  const pt = equirectToScreen(s.lon, s.lat, width, height);
  const isLive = s.status === "LIVE";
  const color = isLive ? "#2dd4bf" : s.status === "READY" ? "#f59e0b" : "#64748b";
  const pulse = isLive && !reducedMotion ? 11 + ((timeMs / 55) % 20) : isLive ? 17 : 12;
  if (isLive || hoveredId === s.id) {
    ctx.setStroke(isLive ? "rgba(45, 212, 191, 0.65)" : "rgba(251, 191, 36, 0.72)", 1.8);
    ctx.beginPath(); ctx.arc(pt.x, pt.y, pulse, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.setFill(color);
  ctx.beginPath(); ctx.arc(pt.x, pt.y, isLive ? 9 : 6.5, 0, Math.PI * 2); ctx.fill();
  ctx.setStroke("#020617", 1.6); ctx.stroke();
}

/** On a narrow screen only the live basin and the one under the finger are named; the rest stay dots. */
function beaconLabels(overview: PlanetOverview, width: number, height: number, hoveredId: string | null): FloatingLabelItem[] {
  return overview.seedheads.filter((s) => width >= 700 || s.status === "LIVE" || s.id === hoveredId).map((s) => {
    const pt = equirectToScreen(s.lon, s.lat, width, height);
    const live = s.status === "LIVE";
    return {
      x: pt.x, y: pt.y - 28, text: live ? `${s.name} · ${String(s.unitCount)} active` : `${s.name} · ${s.status === "READY" ? "Ready" : "Planned"}`,
      accent: live ? "#2dd4bf" : "#64748b", bg: "rgba(6, 9, 14, 0.9)", textColor: live ? "#ccfbf1" : "#cbd5e1", priority: live ? 90 : s.id === hoveredId ? 88 : 40,
    };
  });
}

export function renderEarthLayer(ctx: Canvas2DSink, overview: PlanetOverview, width: number, height: number, timeMs: number, reducedMotion: boolean, hoveredSectorId: string | null, textScale: number): void {
  const frame = equirectToScreen(0, 0, width, height);
  ctx.setRadialGradientFill?.(width / 2, height / 2, 40, width / 2, height / 2, Math.max(width, height) * 0.72, [
    { offset: 0, color: "#14100d" }, { offset: 0.55, color: "#090c11" }, { offset: 1, color: "#030407" },
  ]);
  ctx.fillRect(0, 0, width, height);
  drawStars(ctx, width, height, timeMs);
  ctx.save?.();
  ctx.beginPath(); ctx.roundRect(frame.mapX - 4, frame.mapY - 4, frame.mapW + 8, frame.mapH + 8, 14);
  ctx.setFill("rgba(10, 16, 22, 0.94)"); ctx.fill();
  ctx.clip?.();
  const earthImg = getSprite("earth-apocalypse");
  if (earthImg && ctx.drawCanvasImage) ctx.drawCanvasImage(earthImg, frame.mapX - 4, frame.mapY - 4, frame.mapW + 8, frame.mapH + 8);
  else drawVectorContinents(ctx, width, height);
  ctx.setFill("rgba(180, 95, 32, 0.1)"); ctx.fillRect(frame.mapX, frame.mapY + frame.mapH * 0.18, frame.mapW, frame.mapH * 0.58);
  drawGridLines(ctx, frame.mapX, frame.mapY, frame.mapW, frame.mapH);
  ctx.restore?.();
  ctx.setStroke("rgba(45, 212, 191, 0.42)", 1.5);
  ctx.beginPath(); ctx.roundRect(frame.mapX - 4, frame.mapY - 4, frame.mapW + 8, frame.mapH + 8, 14); ctx.stroke();
  for (const s of overview.seedheads) drawBeacon(ctx, s, width, height, timeMs, reducedMotion, hoveredSectorId);
  drawResolvedLabels(ctx, beaconLabels(overview, width, height, hoveredSectorId), width, height, textScale);
}

export function pickPlanetSectorAtScreen(overview: PlanetOverview, width: number, height: number, sx: number, sy: number): PlanetSeedhead | null {
  for (const s of overview.seedheads) {
    const pt = equirectToScreen(s.lon, s.lat, width, height);
    if ((pt.x - sx) ** 2 + (pt.y - sy) ** 2 <= 28 * 28) return s;
  }
  return null;
}
