import type { Canvas2DSink } from "./canvas-port.js";
import type { StructureView } from "./types.js";

function drawSolarPad(ctx: Canvas2DSink, cx: number, cy: number, z: number): void {
  ctx.setFill("#0f172a");
  ctx.beginPath();
  ctx.moveTo(cx - 10 * z, cy - 2 * z);
  ctx.lineTo(cx - 4 * z, cy - 11 * z);
  ctx.lineTo(cx + 11 * z, cy - 11 * z);
  ctx.lineTo(cx + 6 * z, cy - 2 * z);
  ctx.closePath();
  ctx.fill();
  ctx.setFill("#0284c7");
  ctx.beginPath();
  ctx.moveTo(cx - 8 * z, cy - 3 * z);
  ctx.lineTo(cx - 3 * z, cy - 10 * z);
  ctx.lineTo(cx + 9 * z, cy - 10 * z);
  ctx.lineTo(cx + 5 * z, cy - 3 * z);
  ctx.closePath();
  ctx.fill();
  ctx.setStroke("#7dd3fc", 1.0 * z);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - 1 * z, cy - 10 * z);
  ctx.lineTo(cx - 3 * z, cy - 3 * z);
  ctx.moveTo(cx + 4 * z, cy - 10 * z);
  ctx.lineTo(cx + 2 * z, cy - 3 * z);
  ctx.moveTo(cx - 5.5 * z, cy - 6.5 * z);
  ctx.lineTo(cx + 7 * z, cy - 6.5 * z);
  ctx.stroke();
}

function drawSlagBurner(ctx: Canvas2DSink, cx: number, cy: number, z: number, timeMs: number, reducedMotion: boolean): void {
  ctx.setFill("#334155");
  ctx.fillRect(cx - 7 * z, cy - 14 * z, 14 * z, 14 * z);
  ctx.setFill("#f97316");
  ctx.fillRect(cx - 4 * z, cy - 6 * z, 8 * z, 4 * z);
  const drift = reducedMotion ? 0 : ((timeMs / 900) % 1) * 18 * z;
  ctx.setFill("rgba(30, 41, 59, 0.58)");
  ctx.beginPath();
  ctx.arc(cx - 10 * z - drift, cy - 20 * z, 9 * z, 0, Math.PI * 2);
  ctx.arc(cx - 24 * z - drift, cy - 24 * z, 11 * z, 0, Math.PI * 2);
  ctx.fill();
}

function drawWindTurbine(ctx: Canvas2DSink, cx: number, cy: number, z: number, timeMs: number, reducedMotion: boolean): void {
  ctx.setStroke("#e2e8f0", 2.2 * z);
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx, cy - 20 * z);
  ctx.stroke();
  const angle = reducedMotion ? 0.5 : timeMs / 450;
  for (let i = 0; i < 3; i += 1) {
    const a = angle + (i * Math.PI * 2) / 3;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 20 * z);
    ctx.lineTo(cx + Math.cos(a) * 10 * z, cy - 20 * z + Math.sin(a) * 10 * z);
    ctx.stroke();
  }
  ctx.setFill("#38bdf8");
  ctx.beginPath();
  ctx.arc(cx, cy - 20 * z, 2.2 * z, 0, Math.PI * 2);
  ctx.fill();
}

function drawRadioRelay(ctx: Canvas2DSink, cx: number, cy: number, z: number, timeMs: number, reducedMotion: boolean): void {
  ctx.setStroke("#38bdf8", 1.8 * z);
  ctx.beginPath();
  ctx.moveTo(cx, cy);
  ctx.lineTo(cx, cy - 18 * z);
  ctx.stroke();
  const pulse = reducedMotion ? 8 : 6 + ((timeMs / 80) % 10);
  ctx.setStroke("rgba(56, 189, 248, 0.48)", 1.4 * z);
  ctx.beginPath();
  ctx.arc(cx, cy - 18 * z, pulse * z, 0, Math.PI * 2);
  ctx.stroke();
}

function drawBunker(ctx: Canvas2DSink, cx: number, cy: number, z: number, led: string): void {
  ctx.setFill("#475569");
  ctx.beginPath();
  ctx.roundRect(cx - 8 * z, cy - 10 * z, 16 * z, 10 * z, 3 * z);
  ctx.fill();
  ctx.setStroke("#94a3b8", 1.2 * z);
  ctx.stroke();
  ctx.setFill(led);
  ctx.fillRect(cx - 3 * z, cy - 7 * z, 6 * z, 2.5 * z);
}

function drawTank(ctx: Canvas2DSink, cx: number, cy: number, z: number, accent: string): void {
  ctx.setFill("#cbd5e1");
  ctx.beginPath();
  ctx.roundRect(cx - 5 * z, cy - 13 * z, 10 * z, 13 * z, 4 * z);
  ctx.fill();
  ctx.setStroke(accent, 1.5 * z);
  ctx.stroke();
  ctx.setFill(accent);
  ctx.beginPath();
  ctx.ellipse(cx, cy - 13 * z, 5 * z, 2.2 * z, 0, 0, Math.PI * 2);
  ctx.fill();
}

function drawSeedBed(ctx: Canvas2DSink, cx: number, cy: number, z: number): void {
  ctx.setFill("#78350f");
  ctx.fillRect(cx - 8 * z, cy - 4 * z, 16 * z, 5 * z);
  ctx.setFill("#22c55e");
  for (const ox of [-5, 0, 5]) {
    ctx.beginPath();
    ctx.arc(cx + ox * z, cy - 7 * z, 3 * z, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawBatteryBank(ctx: Canvas2DSink, cx: number, cy: number, z: number): void {
  ctx.setFill("#0f766e");
  ctx.fillRect(cx - 7 * z, cy - 11 * z, 6 * z, 11 * z);
  ctx.fillRect(cx + 1 * z, cy - 11 * z, 6 * z, 11 * z);
  ctx.setFill("#5eead4");
  ctx.fillRect(cx - 5.5 * z, cy - 8 * z, 3 * z, 6 * z);
  ctx.fillRect(cx + 2.5 * z, cy - 8 * z, 3 * z, 6 * z);
}

function drawStructureBody(
  ctx: Canvas2DSink,
  template: StructureView["template"],
  cx: number,
  cy: number,
  z: number,
  timeMs: number,
  reducedMotion: boolean,
): void {
  if (template === "solar_pad") return drawSolarPad(ctx, cx, cy, z);
  if (template === "slag_burner") return drawSlagBurner(ctx, cx, cy, z, timeMs, reducedMotion);
  if (template === "wind_turbine") return drawWindTurbine(ctx, cx, cy, z, timeMs, reducedMotion);
  if (template === "radio_relay") return drawRadioRelay(ctx, cx, cy, z, timeMs, reducedMotion);
  if (template === "storage_depot" || template === "shelter_repair_bay") {
    return drawBunker(ctx, cx, cy, z, template === "shelter_repair_bay" ? "#38bdf8" : "#facc15");
  }
  if (template === "soil_neutralizer" || template === "water_condenser") {
    return drawTank(ctx, cx, cy, z, template === "soil_neutralizer" ? "#2dd4bf" : "#60a5fa");
  }
  if (template === "seed_bed") return drawSeedBed(ctx, cx, cy, z);
  if (template === "battery_bank") return drawBatteryBank(ctx, cx, cy, z);
  if (template === "geothermal_tap") return drawTank(ctx, cx, cy, z, "#f97316");
  if (template === "sensor_mast") return drawRadioRelay(ctx, cx, cy, z, timeMs, reducedMotion);
  drawBunker(ctx, cx, cy, z, "#cbd5e1");
}

export function drawStructureIcon(
  ctx: Canvas2DSink,
  st: StructureView,
  cx: number,
  cy: number,
  z: number,
  timeMs: number,
  reducedMotion: boolean,
): void {
  if (st.status === "IN_PROGRESS") {
    const r = (reducedMotion ? 11 : 10 + Math.sin(timeMs / 240) * 2) * z;
    ctx.setStroke("#f59e0b", 1.8 * z);
    ctx.beginPath();
    ctx.ellipse(cx, cy - 4 * z, r, r * 0.55, 0, 0, Math.PI * 2);
    ctx.stroke();
  }
  drawStructureBody(ctx, st.template, cx, cy, z, timeMs, reducedMotion);
}
