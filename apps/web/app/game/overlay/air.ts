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

/** Drops and grit fly past at three depths: the nearer, the longer, faster and brighter. */
function drawStreaks({ ctx, width, height, timeMs }: Frame, count: number, rgb: string, speed: number, dx: number, dy: number): void {
  for (let depth = 1; depth <= 3; depth += 1) {
    const near = depth / 3; const travel = timeMs * speed * (0.5 + near * 0.7); const length = Math.hypot(dx, dy);
    ctx.setStroke(`rgba(${rgb}, ${(0.12 + near * 0.2).toFixed(2)})`, 0.6 + near * 0.7);
    ctx.beginPath();
    for (let i = depth; i < count; i += 3) {
      const x = ((i * 173.7 + travel * (dx / length)) % (width + 140)) - 70; const y = ((i * 97.3 + (i % 7) * 31 + travel * (dy / length)) % (height + 90)) - 45;
      const long = near * (0.6 + (i % 5) * 0.15);
      ctx.moveTo(x, y); ctx.lineTo(x + dx * long, y + dy * long);
    }
    ctx.stroke();
  }
}

export function drawAir(frame: Frame, weather: WeatherKind): void {
  if (frame.still) return;
  const many = frame.width < 700 ? 0.5 : 1;
  if (weather === "acid_fog") {
    drawMotes(frame, 60 * many, "rgba(190, 210, 70, 0.4)", 0.05);
  } else if (weather === "acid_dust_front") {
    drawStreaks(frame, 45 * many, "245, 190, 120", 0.5, 22, 4);
    drawMotes(frame, 90 * many, "rgba(245, 190, 120, 0.42)", 0.2);
  } else if (weather === "acid_monsoon") {
    drawStreaks(frame, 210 * many, "176, 208, 208", 1.1, 7, 30);
  } else if (weather === "thermal_inversion") {
    drawMotes(frame, 24 * many, "rgba(251, 146, 60, 0.35)", 0.04);
  } else {
    drawMotes(frame, 20 * many, "rgba(214, 196, 168, 0.26)", 0.035);
  }
}
