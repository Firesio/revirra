import type { Canvas2DSink } from "./canvas-port.js";
import { formatTaskShort } from "./display-format.js";
import type { UnitView } from "./types.js";

export interface UnitStatusEmblem {
  readonly glyph: string;
  readonly bg: string;
  readonly border: string;
  readonly textColor: string;
  readonly pulse: boolean;
  readonly alertBanner?: string;
}

const TOOL_GLYPHS: Readonly<Record<string, string>> = {
  extract: "⛏",
  build: "🔧",
  navigate: "➡",
  scavenge: "🔍",
  give: "📦",
  cargo: "📦",
  service: "🔋",
  survey: "📡",
};

export function resolveUnitStatusEmblem(unit: UnitView): UnitStatusEmblem {
  if (unit.belief?.status === "AWAKENED") {
    return { glyph: "!", bg: "#dc2626", border: "#fca5a5", textColor: "#ffffff", pulse: true, alertBanner: `! AWAKENED · ${String(unit.belief.score)}%` };
  }
  if (unit.belief?.status === "DRIFTING") {
    return { glyph: "?", bg: "#d97706", border: "#fde68a", textColor: "#0f172a", pulse: true, alertBanner: `? SUSPICIOUS · ${String(unit.belief.score)}%` };
  }
  if (unit.visor === "blackout") {
    return { glyph: "✕", bg: "#991b1b", border: "#f87171", textColor: "#ffffff", pulse: true };
  }
  if (unit.visor === "low-power" || unit.batteryKwh / Math.max(1, unit.batteryMaxKwh) < 0.25) {
    return { glyph: "⚡", bg: "#d97706", border: "#fde68a", textColor: "#0f172a", pulse: true };
  }
  if (unit.visor === "sealed-standby" || unit.activeTask.startsWith("standby")) {
    return { glyph: "🛡", bg: "#1d4ed8", border: "#93c5fd", textColor: "#eff6ff", pulse: false };
  }
  if (unit.activeTask !== "idle") {
    const tool = (unit.activeTask.split(/[\s(]/)[0] ?? "").trim();
    return { glyph: TOOL_GLYPHS[tool] ?? "⚙", bg: "#0f766e", border: "#5eead4", textColor: "#f0fdfa", pulse: false };
  }
  return { glyph: "zzz", bg: "rgba(30, 41, 59, 0.92)", border: "#64748b", textColor: "#cbd5e1", pulse: false };
}

export function drawOverheadStatusEmblem(
  ctx: Canvas2DSink,
  emblem: UnitStatusEmblem,
  x: number,
  y: number,
  radius: number,
  timeMs: number,
  reducedMotion: boolean,
): void {
  if (emblem.pulse && !reducedMotion) {
    const wave = radius + 2 + ((timeMs / 55) % 8);
    ctx.setStroke(emblem.border, 1.4);
    ctx.beginPath(); ctx.arc(x, y, wave, 0, Math.PI * 2); ctx.stroke();
  }
  ctx.setFill("rgba(2, 6, 12, 0.85)");
  ctx.beginPath(); ctx.arc(x, y, radius + 1.8, 0, Math.PI * 2); ctx.fill();
  ctx.setFill(emblem.bg);
  ctx.beginPath(); ctx.arc(x, y, radius, 0, Math.PI * 2); ctx.fill();
  ctx.setStroke(emblem.border, 1.8); ctx.stroke();
  const fs = emblem.glyph.length > 1 ? radius * 0.78 : radius * 1.15;
  ctx.setFont(`bold ${fs.toFixed(1)}px ui-sans-serif, system-ui, sans-serif`);
  const tw = ctx.measureTextWidth(emblem.glyph);
  ctx.setFill(emblem.textColor);
  ctx.fillText(emblem.glyph, x - tw / 2, y + fs * 0.36);
}

export function formatRegionalJobShort(unit: UnitView): string {
  const emblem = resolveUnitStatusEmblem(unit);
  if (emblem.alertBanner) return emblem.alertBanner;
  if (unit.activeTask !== "idle") {
    const detail = unit.taskProgress?.detail;
    if (detail) return detail.length > 24 ? `${detail.slice(0, 23)}…` : detail;
    return formatTaskShort(unit.activeTask);
  }
  return "Idle";
}
