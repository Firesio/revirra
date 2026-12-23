import type { Canvas2DSink } from "./canvas-port.js";
import { type AnimSheet, drawSpriteFrame } from "./sprite-atlas.js";
import type { StructureView } from "./types.js";

type ConstructionStage = 0 | 25 | 50 | 75 | 100;

function resolveConstructionStage(st: StructureView): ConstructionStage {
  if (st.status === "OPERATIONAL") return 100;
  const p = st.progressPct;
  if (p < 25) return 0;
  if (p < 50) return 25;
  if (p < 75) return 50;
  return 75;
}

function drawFoundationPad(ctx: Canvas2DSink, cx: number, cy: number, z: number, sz: number, stage: ConstructionStage): void {
  ctx.setFill("rgba(30, 41, 59, 0.88)");
  ctx.beginPath(); ctx.ellipse(cx, cy + 1 * z, sz * 0.4, sz * 0.19, 0, 0, Math.PI * 2); ctx.fill();
  ctx.setStroke(stage === 0 ? "rgba(56, 189, 248, 0.72)" : "rgba(245, 158, 11, 0.7)", 1.5);
  ctx.stroke();
  for (const [ox, oy] of [[-0.32, -0.06], [0.32, -0.06], [-0.26, 0.1], [0.26, 0.1]] as const) {
    ctx.setFill("#f59e0b");
    ctx.fillRect(cx + ox * sz - 1.5 * z, cy + oy * sz - 5 * z, 3 * z, 6 * z);
  }
}

function drawScaffoldingAndWelds(ctx: Canvas2DSink, cx: number, cy: number, z: number, sz: number, stage: ConstructionStage, timeMs: number, reducedMotion: boolean): void {
  ctx.setStroke("rgba(148, 163, 184, 0.72)", 1.5 * z);
  const h = stage === 25 ? sz * 0.34 : stage === 50 ? sz * 0.56 : sz * 0.7;
  ctx.beginPath();
  ctx.moveTo(cx - sz * 0.32, cy); ctx.lineTo(cx - sz * 0.32, cy - h);
  ctx.moveTo(cx + sz * 0.32, cy); ctx.lineTo(cx + sz * 0.32, cy - h);
  if (stage >= 50) {
    ctx.moveTo(cx - sz * 0.32, cy - h * 0.55); ctx.lineTo(cx + sz * 0.32, cy - h * 0.55);
    ctx.moveTo(cx - sz * 0.32, cy - h); ctx.lineTo(cx + sz * 0.42, cy - h - sz * 0.16);
  }
  ctx.stroke();
  if (stage === 50 && !reducedMotion && Math.floor(timeMs / 100) % 2 === 0) {
    ctx.setFill("#fef08a"); ctx.beginPath(); ctx.arc(cx + sz * 0.12, cy - h * 0.65, 3.2 * z, 0, Math.PI * 2); ctx.fill();
  }
  if (stage === 75) {
    const pulse = reducedMotion ? 0.85 : 0.45 + 0.5 * Math.abs(Math.sin(timeMs / 240));
    ctx.setFill(`rgba(251, 191, 36, ${pulse.toFixed(2)})`);
    ctx.beginPath(); ctx.arc(cx, cy - sz * 0.2, 3 * z, 0, Math.PI * 2); ctx.fill();
  }
}

function drawClippedSprite(
  ctx: Canvas2DSink, img: object | null, sheet: AnimSheet | null,
  cx: number, dy: number, sz: number, frac: number, timeMs: number, still: boolean, speed: number,
): void {
  if (frac >= 0.99) { drawSpriteFrame(ctx, sheet, img, cx - sz / 2, dy - sz * 0.78, sz, sz, timeMs, still, speed); return; }
  const topY = dy - sz * 0.78 + sz * (1 - frac);
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx - sz / 2, topY);
  ctx.lineTo(cx + sz / 2, topY);
  ctx.lineTo(cx + sz / 2, topY + sz * frac + 4);
  ctx.lineTo(cx - sz / 2, topY + sz * frac + 4);
  ctx.closePath();
  ctx.clip();
  drawSpriteFrame(ctx, null, img, cx - sz / 2, dy - sz * 0.78, sz, sz, timeMs, still, speed);
  ctx.restore();
}

function drawFaultOverlay(ctx: Canvas2DSink, st: StructureView, cx: number, cy: number, z: number, sz: number, timeMs: number, reducedMotion: boolean): void {
  const integrity = st.integrityPct;
  if (st.status !== "FAULTED" && integrity >= 75) return;
  const rise = reducedMotion ? 8 * z : ((timeMs / 750) % 1) * 16 * z;
  ctx.setFill("rgba(30, 36, 46, 0.58)");
  ctx.beginPath(); ctx.arc(cx + 4 * z, cy - sz * 0.48 - rise, 6 * z, 0, Math.PI * 2); ctx.fill();
  if ((st.status === "FAULTED" || integrity < 45) && !reducedMotion && Math.floor(timeMs / 150) % 2 === 0) {
    ctx.setStroke("#f87171", 1.8 * z);
    ctx.beginPath(); ctx.moveTo(cx - 5 * z, cy - sz * 0.36); ctx.lineTo(cx + 2 * z, cy - sz * 0.24); ctx.lineTo(cx - 2 * z, cy - sz * 0.14); ctx.stroke();
  }
}

export function drawStructureStageOverlay(
  ctx: Canvas2DSink, st: StructureView, img: object | null, sheet: AnimSheet | null, cx: number, dy: number,
  z: number, sz: number, timeMs: number, reducedMotion: boolean, speed = 1,
): void {
  const stage = resolveConstructionStage(st);
  if (stage < 100) drawFoundationPad(ctx, cx, dy, z, sz, stage);
  const frac = stage === 0 ? 0 : stage === 25 ? 0.32 : stage === 50 ? 0.58 : stage === 75 ? 0.84 : 1;
  if (frac > 0) drawClippedSprite(ctx, img, sheet, cx, dy, sz, frac, timeMs, reducedMotion, speed);
  if (stage >= 25 && stage < 100) drawScaffoldingAndWelds(ctx, cx, dy, z, sz, stage, timeMs, reducedMotion);
  if (stage < 100) {
    const bw = Math.max(24, sz * 0.56);
    ctx.setFill("rgba(2, 4, 8, 0.9)"); ctx.fillRect(cx - bw / 2, dy + 6 * z, bw, 3.6);
    ctx.setFill("#fbbf24"); ctx.fillRect(cx - bw / 2, dy + 6 * z, bw * Math.max(0.08, st.progressPct / 100), 3.6);
  }
  drawFaultOverlay(ctx, st, cx, dy, z, sz, timeMs, reducedMotion);
}
