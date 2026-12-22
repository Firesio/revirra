import {
  addMaterial,
  canStructureShareWith,
  getMaterialQty,
  hasActiveWeather,
  markDirtyCell,
  markDirtyStructure,
  removeMaterial,
} from "../helpers/state-utils";
import type {
  MaterialId,
  PowerProducerChannelSpec,
  PowerStorageChannelSpec,
  WaterCondenserChannelSpec,
} from "../types/index";
import { daylightAt } from "../helpers/sky";
import type { ChannelContext } from "./registry";

export function handlePowerProducer(
  spec: PowerProducerChannelSpec,
  ctx: ChannelContext,
): void {
  const integrityFactor = Math.max(0, ctx.structure.integrityPct / 100);
  ctx.structure.outputKw = 0;
  if (integrityFactor <= 0.05) {
    ctx.structure.activeBurnFuel = null;
    return;
  }
  const tierMult = ctx.structure.tier === 3 ? 1.6 : 1.0;
  const kw = computeProducerKw(spec, ctx) * integrityFactor * tierMult;
  ctx.structure.outputKw = Number(kw.toFixed(2));
  ctx.hexPool.generatedKw += kw;
  if (ctx.structure.tier >= 2) {
    ctx.hexPool.hasTier2Producer = true;
  }
}

function computeProducerKw(
  spec: PowerProducerChannelSpec,
  ctx: ChannelContext,
): number {
  switch (spec.kind) {
    case "solar":
      return computeSolarKw(spec.baseKw, ctx);
    case "wind":
      return computeWindKw(spec.baseKw, ctx);
    case "geothermal":
      return spec.baseKw * Math.max(0.25, ctx.cell.geothermalIndex);
    case "fuel_burn":
      return computeFuelBurnKw(spec, ctx);
  }
}

function computeSolarKw(baseKw: number, ctx: ChannelContext): number {
  const daylight = daylightAt(ctx.state, ctx.cell);
  let weatherFactor = 1.0;
  if (hasActiveWeather(ctx.state, "acid_dust_front", ctx.cell)) {
    weatherFactor = ctx.structure.tier === 3 ? 0.35 : 0.1;
  } else if (hasActiveWeather(ctx.state, "thermal_inversion", ctx.cell)) {
    weatherFactor = 1.3;
  }
  const cleanAirBonus = ctx.cell.revivalMetrics.airPurity >= 0.7 ? 1.25 : 1.0;
  const sootPenalty = 0.5 + 0.5 * ctx.cell.revivalMetrics.airPurity;
  return baseKw * ctx.cell.sunlightIndex * daylight * weatherFactor * sootPenalty * cleanAirBonus;
}

function computeWindKw(baseKw: number, ctx: ChannelContext): number {
  if (hasActiveWeather(ctx.state, "thermal_inversion", ctx.cell)) {
    return 0;
  }
  const stormBoost = hasActiveWeather(ctx.state, "acid_dust_front", ctx.cell) ? 1.25 : 1.0;
  return baseKw * ctx.cell.windIndex * stormBoost;
}

function computeFuelBurnKw(
  spec: PowerProducerChannelSpec,
  ctx: ChannelContext,
): number {
  const throttle = (ctx.structure.throttlePct ?? 100) / 100;
  if (throttle <= 0) {
    ctx.structure.activeBurnFuel = null;
    return 0;
  }
  const fuelNeeded = (spec.fuelKgPerHour ?? 10) * ctx.dtHours * throttle;
  const primary = spec.fuelMaterial ?? "carbon_slag";
  const drawn = drawHexMaterial(ctx, primary, fuelNeeded);
  if (drawn >= fuelNeeded * 0.5) {
    ctx.structure.activeBurnFuel = primary;
    markDirtyStructure(ctx.state, ctx.structure.structureId);
    return spec.baseKw * throttle * (drawn / fuelNeeded);
  }
  if (spec.fallbackFuelMaterial && ctx.cell.revivalMetrics.biomass > 0.05) {
    ctx.cell.revivalMetrics.biomass = Math.max(
      0,
      ctx.cell.revivalMetrics.biomass - 0.015 * throttle,
    );
    ctx.structure.activeBurnFuel = "biomass";
    markDirtyCell(ctx.state, ctx.cell.h3Index);
    markDirtyStructure(ctx.state, ctx.structure.structureId);
    return spec.baseKw * throttle * 0.75;
  }
  ctx.structure.activeBurnFuel = null;
  return 0;
}

export function drawHexMaterial(
  ctx: ChannelContext,
  material: MaterialId,
  amount: number,
): number {
  let remaining = amount;
  let pulled = removeMaterial(ctx.structure.storageInventory, material, remaining);
  remaining -= pulled;
  if (remaining > 0) {
    const fromGround = removeMaterial(ctx.cell.groundItems, material, remaining);
    pulled += fromGround;
    remaining -= fromGround;
  }
  if (remaining > 0) {
    pulled += pullFromUnlockedDepots(ctx, material, remaining);
  }
  return pulled;
}

/** What a structure can draw on: its own hopper, the ground, and the stores on the cell that are open to it. */
export function countHexMaterial(ctx: ChannelContext, material: MaterialId): number {
  const own = getMaterialQty(ctx.structure.storageInventory, material) + getMaterialQty(ctx.cell.groundItems, material);
  return openStores(ctx).reduce((sum, s) => sum + getMaterialQty(s.storageInventory, material), own);
}

function openStores(ctx: ChannelContext) {
  return Object.values(ctx.state.structures).filter(
    (s) =>
      s.h3Index === ctx.cell.h3Index &&
      s.structureId !== ctx.structure.structureId &&
      s.status === "OPERATIONAL" &&
      canStructureShareWith(ctx.structure, s),
  );
}

function pullFromUnlockedDepots(
  ctx: ChannelContext,
  material: MaterialId,
  amount: number,
): number {
  let remaining = amount;
  let pulled = 0;
  for (const s of openStores(ctx)) {
    if (remaining <= 0) {
      break;
    }
    if (getMaterialQty(s.storageInventory, material) > 0) {
      const taken = removeMaterial(s.storageInventory, material, remaining);
      pulled += taken;
      remaining -= taken;
      markDirtyStructure(ctx.state, s.structureId);
    }
  }
  return pulled;
}

export function handlePowerStorage(
  spec: PowerStorageChannelSpec,
  ctx: ChannelContext,
): void {
  const usable = Math.min(ctx.structure.storedKwh, spec.dischargeKw * ctx.dtHours);
  ctx.hexPool.storageAvailableKwh += usable;
  ctx.hexPool.storageStructures.push({ structure: ctx.structure, spec });
}

export function handleWaterCondenser(
  spec: WaterCondenserChannelSpec,
  ctx: ChannelContext,
): void {
  const availKw =
    ctx.hexPool.generatedKw +
    ctx.hexPool.storageAvailableKwh / Math.max(ctx.dtHours, 0.001) -
    ctx.hexPool.demandKw;
  if (availKw < spec.powerKw) {
    return;
  }
  ctx.hexPool.demandKw += spec.powerKw;
  const monsoonBoost = hasActiveWeather(ctx.state, "acid_monsoon", ctx.cell)
    ? spec.monsoonMultiplier
    : 1.0;
  const nearGreen =
    ctx.cell.isGreenHex ||
    ctx.cell.neighbors.some((nb) => ctx.state.cells[nb]?.isGreenHex === true);
  const greenBoost = nearGreen ? 1.5 : 1.0;
  const yieldKg =
    spec.waterKgPerHour *
    ctx.dtHours *
    Math.max(0.25, ctx.cell.waterAvailability) *
    monsoonBoost *
    greenBoost;
  addMaterial(ctx.structure.storageInventory, "fresh_water", yieldKg);
  markDirtyStructure(ctx.state, ctx.structure.structureId);
}
