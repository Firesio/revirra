import type { Canvas2DSink } from "./canvas-port.js";
import { dayPart } from "./display-format.js";
import type { SectorBootstrap } from "./types.js";

function drawAshMotes(ctx: Canvas2DSink, width: number, height: number, timeMs: number, count: number, color: string, speed: number): void {
  ctx.setFill(color);
  for (let i = 0; i < count; i += 1) {
    const px = ((i * 223 + timeMs * speed * (0.4 + (i % 5) * 0.14)) % (width + 40)) - 20;
    const py = ((i * 131 + Math.sin(timeMs / 1800 + i) * 18 + timeMs * speed * 0.18) % (height + 40)) - 20;
    const sz = i % 6 === 0 ? 2.1 : 1.2;
    ctx.fillRect(px, py, sz, sz);
  }
}

function drawVignette(ctx: Canvas2DSink, width: number, height: number): void {
  if (!ctx.setRadialGradientFill) return;
  const maxR = Math.hypot(width, height) * 0.56;
  ctx.setRadialGradientFill(width / 2, height / 2, maxR * 0.45, width / 2, height / 2, maxR, [
    { offset: 0, color: "rgba(0, 0, 0, 0)" },
    { offset: 1, color: "rgba(4, 6, 10, 0.34)" },
  ]);
  ctx.fillRect(0, 0, width, height);
}

export function drawAtmosphereAndWeather(
  ctx: Canvas2DSink,
  state: SectorBootstrap,
  width: number,
  height: number,
  timeMs: number,
  reducedMotion: boolean,
): void {
  const part = dayPart(state.dayPhase);
  if (part !== "Day") {
    ctx.setFill(part === "Night" ? "rgba(18, 28, 52, 0.26)" : "rgba(120, 58, 40, 0.13)");
    ctx.fillRect(0, 0, width, height);
  }
  if (state.weather === "acid_dust_front") {
    ctx.setFill("rgba(154, 72, 14, 0.24)");
    ctx.fillRect(0, 0, width, height);
    if (!reducedMotion) {
      drawStreaks(ctx, width, height, timeMs, 0.28, "rgba(251, 191, 36, 0.34)", 1.5, 38, state.windDeg);
      drawAshMotes(ctx, width, height, timeMs, 36, "rgba(245, 180, 90, 0.45)", 0.14);
    }
  } else if (state.weather === "acid_monsoon") {
    ctx.setFill("rgba(16, 28, 56, 0.30)");
    ctx.fillRect(0, 0, width, height);
    if (!reducedMotion) {
      drawStreaks(ctx, width, height, timeMs, 0.55, "rgba(125, 211, 252, 0.38)", 1.3, 52, state.windDeg);
      if ((timeMs % 7400) < 90) { ctx.setFill("rgba(186, 230, 253, 0.16)"); ctx.fillRect(0, 0, width, height); }
    }
  } else if (state.weather === "thermal_inversion") {
    ctx.setFill("rgba(120, 53, 15, 0.16)");
    ctx.fillRect(0, 0, width, height);
    if (!reducedMotion) drawAshMotes(ctx, width, height, timeMs, 24, "rgba(251, 146, 60, 0.35)", 0.04);
  } else if (!reducedMotion) {
    drawAshMotes(ctx, width, height, timeMs, 22, "rgba(214, 196, 168, 0.28)", 0.035);
  }
  drawVignette(ctx, width, height);
}

function drawStreaks(
  ctx: Canvas2DSink,
  width: number,
  height: number,
  timeMs: number,
  speed: number,
  color: string,
  lineWidth: number,
  count: number,
  windDeg: number,
): void {
  ctx.setStroke(color, lineWidth);
  const rad = ((windDeg - 90) * Math.PI) / 180;
  const dx = Math.cos(rad) * 38;
  const dy = Math.sin(rad) * 20 + 16;
  for (let i = 0; i < count; i += 1) {
    const px = ((i * 173 + timeMs * speed) % (width + 140)) - 70;
    const py = ((i * 97 + timeMs * speed * 0.55) % (height + 90)) - 45;
    ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px + dx, py + dy); ctx.stroke();
  }
}

export function drawWarmNightGlow(ctx: Canvas2DSink, x: number, y: number, radius: number, color: string): void {
  if (!ctx.setRadialGradientFill) return;
  ctx.setRadialGradientFill(x, y, 2, x, y, radius, [
    { offset: 0, color },
    { offset: 1, color: "rgba(0,0,0,0)" },
  ]);
  ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.fill();
}
