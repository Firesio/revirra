/** Dust, rain and ash in the air while the view is close to the ground. */

import type { WeatherKind } from "../types.js";
import type { Frame } from "./marks.js";

function drawMotes({ ctx, width, height, timeMs }: Frame, count: number, color: string, speed: number): void {
  ctx.setFill(color);
  for (let i = 0; i < count; i += 1) {
    const x = ((i * 223 + timeMs * speed * (0.4 + (i % 5) * 0.14)) % (width + 40)) - 20;
    const y = ((i * 131 + Math.sin(timeMs / 1800 + i) * 18 + timeMs * speed * 0.18) % (height + 40)) - 20;
    const size = i % 6 === 0 ? 2.1 : 1.2;
    ctx.fillRect(x, y, size, size);
  }
}

function drawStreaks({ ctx, width, height, timeMs }: Frame, count: number, color: string, speed: number, dx: number, dy: number): void {
  ctx.setStroke(color, 1.4);
  ctx.beginPath();
  for (let i = 0; i < count; i += 1) {
    const x = ((i * 173 + timeMs * speed) % (width + 140)) - 70;
    const y = ((i * 97 + timeMs * speed * 0.55) % (height + 90)) - 45;
    ctx.moveTo(x, y); ctx.lineTo(x + dx, y + dy);
  }
  ctx.stroke();
}

export function drawAir(frame: Frame, weather: WeatherKind): void {
  if (frame.still) return;
  const many = frame.width < 700 ? 0.5 : 1;
  if (weather === "acid_dust_front") {
    drawStreaks(frame, 38 * many, "rgba(251, 191, 36, 0.3)", 0.28, 36, 9);
    drawMotes(frame, 36 * many, "rgba(245, 180, 90, 0.45)", 0.14);
  } else if (weather === "acid_monsoon") {
    drawStreaks(frame, 60 * many, "rgba(148, 190, 190, 0.36)", 0.55, 10, 34);
  } else if (weather === "thermal_inversion") {
    drawMotes(frame, 24 * many, "rgba(251, 146, 60, 0.35)", 0.04);
  } else {
    drawMotes(frame, 20 * many, "rgba(214, 196, 168, 0.26)", 0.035);
  }
}
