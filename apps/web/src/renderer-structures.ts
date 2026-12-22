import type { Canvas2DSink } from "./canvas-port.js";
import { getSprite, structureSpriteKey } from "./sprite-atlas.js";
import type { StructureView } from "./types.js";

function drawFallbackStructure(ctx: Canvas2DSink, template: StructureView["template"], cx: number, cy: number, z: number): void {
  if (template === "solar_pad") {
    ctx.setFill("#0284c7"); ctx.fillRect(cx - 8 * z, cy - 9 * z, 16 * z, 7 * z);
    ctx.setStroke("#7dd3fc", 1.2 * z); ctx.strokeRect(cx - 8 * z, cy - 9 * z, 16 * z, 7 * z);
  } else if (template === "wind_turbine" || template === "radio_relay" || template === "sensor_mast") {
    ctx.setStroke(template === "wind_turbine" ? "#e2e8f0" : "#38bdf8", 2 * z);
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx, cy - 18 * z); ctx.stroke();
  } else if (template === "slag_burner") {
    ctx.setFill("#334155"); ctx.fillRect(cx - 7 * z, cy - 14 * z, 14 * z, 14 * z);
    ctx.setFill("#f97316"); ctx.fillRect(cx - 4 * z, cy - 6 * z, 8 * z, 4 * z);
  } else {
    ctx.setFill("#475569"); ctx.beginPath(); ctx.roundRect(cx - 8 * z, cy - 10 * z, 16 * z, 10 * z, 3 * z); ctx.fill();
    ctx.setFill(template === "seed_bed" ? "#22c55e" : "#2dd4bf"); ctx.fillRect(cx - 3 * z, cy - 7 * z, 6 * z, 2.5 * z);
  }
}

function drawStructureFx(ctx: Canvas2DSink, st: StructureView, cx: number, cy: number, z: number, timeMs: number, reducedMotion: boolean): void {
  if (st.status === "IN_PROGRESS") {
    const r = (reducedMotion ? 13 : 12 + Math.sin(timeMs / 240) * 2.5) * z;
    ctx.setStroke("#f59e0b", 2 * z);
    ctx.beginPath(); ctx.ellipse(cx, cy - 2 * z, r, r * 0.52, 0, 0, Math.PI * 2); ctx.stroke();
  } else if (st.status === "FAULTED" && (reducedMotion || Math.floor(timeMs / 250) % 2 === 0)) {
    ctx.setStroke("#ef4444", 2 * z);
    ctx.beginPath(); ctx.arc(cx, cy - 16 * z, 5 * z, 0, Math.PI * 2); ctx.stroke();
  }
  if (st.template === "slag_burner" && !reducedMotion) {
    const drift = ((timeMs / 850) % 1) * 18 * z;
    ctx.setFill("rgba(22, 26, 34, 0.55)");
    ctx.beginPath();
    ctx.arc(cx - 8 * z - drift, cy - 28 * z, 8 * z, 0, Math.PI * 2);
    ctx.arc(cx - 18 * z - drift, cy - 34 * z, 10 * z, 0, Math.PI * 2);
    ctx.fill();
  } else if ((st.template === "radio_relay" || st.template === "sensor_mast") && !reducedMotion) {
    const pulse = 5 + ((timeMs / 85) % 14);
    ctx.setStroke("rgba(45, 212, 191, 0.5)", 1.3 * z);
    ctx.beginPath(); ctx.arc(cx, cy - 26 * z, pulse * z, 0, Math.PI * 2); ctx.stroke();
  } else if (st.template === "geothermal_tap" && !reducedMotion) {
    const rise = ((timeMs / 750) % 1) * 12 * z;
    ctx.setFill("rgba(226, 232, 240, 0.42)");
    ctx.beginPath(); ctx.arc(cx, cy - 24 * z - rise, 6 * z, 0, Math.PI * 2); ctx.fill();
  }
}

function drawStructureBaseRing(ctx: Canvas2DSink, st: StructureView, cx: number, cy: number, z: number, sz: number, timeMs: number, reducedMotion: boolean, hovered: boolean): void {
  if (hovered) {
    const color = st.status === "OPERATIONAL" ? "#4ade80" : st.status === "IN_PROGRESS" ? "#fbbf24" : "#f87171";
    const pulse = reducedMotion ? 1 : 1 + Math.sin(timeMs / 170) * 0.08;
    ctx.save?.();
    ctx.setFill(st.status === "OPERATIONAL" ? "rgba(74, 222, 128, 0.2)" : "rgba(251, 191, 36, 0.18)");
    ctx.beginPath(); ctx.ellipse(cx, cy + 1 * z, sz * 0.52 * pulse, sz * 0.25 * pulse, 0, 0, Math.PI * 2); ctx.fill();
    ctx.setStroke(color, 2.2); ctx.setLineDash?.([5, 4]);
    ctx.beginPath(); ctx.ellipse(cx, cy + 1 * z, sz * 0.52 * pulse, sz * 0.25 * pulse, 0, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash?.([]);
    ctx.restore?.();
    return;
  }
  if (st.status === "OPERATIONAL") {
    ctx.setFill("rgba(34, 197, 94, 0.14)");
    ctx.beginPath(); ctx.ellipse(cx, cy + 1 * z, sz * 0.42, sz * 0.2, 0, 0, Math.PI * 2); ctx.fill();
    ctx.setStroke("rgba(74, 222, 128, 0.35)", 1.5); ctx.stroke();
  }
}

export function drawStructureIcon(
  ctx: Canvas2DSink, st: StructureView, cx: number, cy: number, z: number,
  timeMs: number, reducedMotion: boolean, hovered = false,
): void {
  drawStructureFx(ctx, st, cx, cy, z, timeMs, reducedMotion);
  const baseSz = Math.max(46, Math.min(88, 60 * z));
  const sz = hovered ? baseSz * 1.09 : baseSz;
  const dy = hovered ? cy - 2 * z : cy;
  drawStructureBaseRing(ctx, st, cx, cy, z, sz, timeMs, reducedMotion, hovered);
  ctx.setFill("rgba(2, 4, 8, 0.48)");
  ctx.beginPath(); ctx.ellipse(cx, cy + 1 * z, sz * 0.36, sz * 0.16, 0, 0, Math.PI * 2); ctx.fill();
  const img = getSprite(structureSpriteKey(st.template));
  if (img && ctx.drawCanvasImage) {
    ctx.save?.();
    if (st.status === "IN_PROGRESS") ctx.setAlpha?.(0.72);
    ctx.drawCanvasImage(img, cx - sz / 2, dy - sz * 0.78, sz, sz);
    ctx.restore?.();
    return;
  }
  drawFallbackStructure(ctx, st.template, cx, dy, z);
}
