import type { Canvas2DSink } from "./canvas-port.js";
import type { SectorBootstrap } from "./types.js";

export function drawAtmosphereAndWeather(
  ctx: Canvas2DSink,
  state: SectorBootstrap,
  width: number,
  height: number,
  timeMs: number,
  reducedMotion: boolean,
): void {
  const isNight = state.dayPhase < 0.25 || state.dayPhase > 0.82;
  if (isNight) {
    ctx.setFill("rgba(8, 15, 38, 0.34)");
    ctx.fillRect(0, 0, width, height);
  }
  if (state.weather === "acid_dust_front") {
    ctx.setFill("rgba(180, 83, 9, 0.17)");
    ctx.fillRect(0, 0, width, height);
    if (!reducedMotion) {
      drawStreaks(ctx, width, height, timeMs, 0.22, "rgba(251, 191, 36, 0.28)", 1.4, 28, state.windDeg);
    }
  } else if (state.weather === "acid_monsoon") {
    ctx.setFill("rgba(23, 37, 84, 0.22)");
    ctx.fillRect(0, 0, width, height);
    if (!reducedMotion) {
      drawStreaks(ctx, width, height, timeMs, 0.48, "rgba(125, 211, 252, 0.34)", 1.2, 42, state.windDeg);
    }
  } else if (state.weather === "thermal_inversion") {
    ctx.setFill("rgba(120, 53, 15, 0.12)");
    ctx.fillRect(0, 0, width, height);
  }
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
  const dx = Math.cos(rad) * 32;
  const dy = Math.sin(rad) * 18 + 14;
  for (let i = 0; i < count; i += 1) {
    const px = ((i * 173 + timeMs * speed) % (width + 120)) - 60;
    const py = ((i * 97 + timeMs * speed * 0.55) % (height + 80)) - 40;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(px + dx, py + dy);
    ctx.stroke();
  }
}

export function drawWarmNightGlow(ctx: Canvas2DSink, x: number, y: number, radius: number, color: string): void {
  if (!ctx.setRadialGradientFill) return;
  ctx.setRadialGradientFill(x, y, 2, x, y, radius, [
    { offset: 0, color },
    { offset: 1, color: "rgba(0,0,0,0)" },
  ]);
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}
