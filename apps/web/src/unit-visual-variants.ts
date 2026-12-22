import type { Canvas2DSink } from "./canvas-port.js";
import type { AuxRetrofitId, MapHexCell, UnitView } from "./types.js";

export interface UnitVisualState {
  readonly powerTier: "blackout" | "low" | "charging" | "nominal";
  readonly damageTier: "critical" | "light" | "intact";
  readonly retrofits: readonly AuxRetrofitId[];
}

export function resolveUnitVisualState(unit: UnitView, cell: MapHexCell | undefined, dayPhase: number): UnitVisualState {
  const battPct = unit.batteryKwh / Math.max(1, unit.batteryMaxKwh);
  const isDay = dayPhase >= 0.25 && dayPhase <= 0.82;
  const hasPower = cell?.structures.some((s) => s.status === "OPERATIONAL" && (s.template === "solar_pad" || s.template === "wind_turbine" || s.template === "geothermal_tap" || s.template === "slag_burner")) === true;
  const powerTier: UnitVisualState["powerTier"] =
    unit.visor === "blackout" || battPct <= 0.01 ? "blackout"
      : battPct < 0.25 || unit.visor === "low-power" ? "low"
        : hasPower && isDay && battPct < 0.98 ? "charging"
          : "nominal";
  const damageTier: UnitVisualState["damageTier"] = unit.hullPct < 45 ? "critical" : unit.hullPct < 75 ? "light" : "intact";
  const retrofits = unit.auxRetrofits.filter((r): r is AuxRetrofitId => r !== null);
  return { powerTier, damageTier, retrofits };
}

function drawRetrofits(ctx: Canvas2DSink, retrofits: readonly AuxRetrofitId[], x: number, y: number, z: number, sz: number, timeMs: number, reducedMotion: boolean): void {
  for (const r of retrofits) {
    if (r === "solar_canopy") {
      ctx.setFill("#0284c7"); ctx.fillRect(x - sz * 0.26, y - sz * 0.72, sz * 0.52, sz * 0.14);
      ctx.setStroke("#7dd3fc", 1.1); ctx.strokeRect(x - sz * 0.26, y - sz * 0.72, sz * 0.52, sz * 0.14);
    } else if (r === "acid_plating") {
      ctx.setStroke("#fbbf24", 2);
      ctx.beginPath(); ctx.moveTo(x - sz * 0.34, y - sz * 0.22); ctx.lineTo(x - sz * 0.22, y - sz * 0.06);
      ctx.moveTo(x + sz * 0.34, y - sz * 0.22); ctx.lineTo(x + sz * 0.22, y - sz * 0.06); ctx.stroke();
    } else if (r === "high_gain_rf") {
      ctx.setStroke("#38bdf8", 1.6); ctx.beginPath(); ctx.moveTo(x + sz * 0.2, y - sz * 0.56); ctx.lineTo(x + sz * 0.2, y - sz * 0.88); ctx.stroke();
      const wave = reducedMotion ? 5 : 3 + ((timeMs / 180) % 9);
      ctx.setStroke("rgba(56, 189, 248, 0.55)", 1.1); ctx.beginPath(); ctx.arc(x + sz * 0.2, y - sz * 0.88, wave * z, 0, Math.PI * 2); ctx.stroke();
    } else if (r === "aux_battery") {
      ctx.setFill("#2dd4bf"); ctx.fillRect(x - sz * 0.34, y - sz * 0.38, sz * 0.14, sz * 0.22);
    } else {
      ctx.setStroke("#f59e0b", 1.4); ctx.strokeRect(x - sz * 0.28, y - sz * 0.52, sz * 0.16, sz * 0.18);
    }
  }
}

function drawPowerAndDamageFx(ctx: Canvas2DSink, vs: UnitVisualState, x: number, y: number, z: number, sz: number, timeMs: number, reducedMotion: boolean): void {
  if (vs.powerTier === "blackout" && (reducedMotion || Math.floor(timeMs / 500) % 2 === 0)) {
    ctx.setFill("#ef4444"); ctx.beginPath(); ctx.arc(x, y - sz * 0.55, 3.2 * z, 0, Math.PI * 2); ctx.fill();
  } else if (vs.powerTier === "low" && (reducedMotion || Math.floor(timeMs / 260) % 2 === 0)) {
    ctx.setFill("#f59e0b"); ctx.beginPath(); ctx.arc(x - sz * 0.18, y - sz * 0.52, 2.8 * z, 0, Math.PI * 2); ctx.fill();
  } else if (vs.powerTier === "charging") {
    const lift = reducedMotion ? 10 * z : ((timeMs / 800) % 1) * 18 * z;
    ctx.setFill("#4ade80");
    ctx.beginPath(); ctx.arc(x - sz * 0.24, y - sz * 0.18 - lift, 2.2 * z, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(x + sz * 0.22, y - sz * 0.1 - lift * 0.85, 2 * z, 0, Math.PI * 2); ctx.fill();
  }
  if (vs.damageTier !== "intact") {
    const rise = reducedMotion ? 8 * z : ((timeMs / 700) % 1) * 14 * z;
    ctx.setFill(vs.damageTier === "critical" ? "rgba(24, 28, 36, 0.72)" : "rgba(71, 85, 105, 0.45)");
    ctx.beginPath(); ctx.arc(x + sz * 0.14, y - sz * 0.5 - rise, (vs.damageTier === "critical" ? 6 : 4) * z, 0, Math.PI * 2); ctx.fill();
    if (vs.damageTier === "critical" && !reducedMotion && Math.floor(timeMs / 140) % 2 === 0) {
      ctx.setFill("#fb923c"); ctx.fillRect(x - sz * 0.08, y - sz * 0.34, 3.2 * z, 3.2 * z);
    }
  }
}

export function drawUnitVariantLayers(
  ctx: Canvas2DSink, vs: UnitVisualState, x: number, y: number, z: number,
  sz: number, timeMs: number, reducedMotion: boolean,
): void {
  drawRetrofits(ctx, vs.retrofits, x, y, z, sz, timeMs, reducedMotion);
  drawPowerAndDamageFx(ctx, vs, x, y, z, sz, timeMs, reducedMotion);
}
