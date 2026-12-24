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
  CatalogueData,
  HexCell,
  MaterialId,
  PowerProducerChannelSpec,
  PowerStorageChannelSpec,
  StructureInstance,
  WaterCondenserChannelSpec,
  WorldState,
} from "../types/index";
import { dustLeftAt } from "../helpers/air-filter";
import { fogAcidAt } from "../helpers/acid-fog";
import { crowdingFactor } from "../helpers/crowding";
import { daylightAt, daylightWhen, meanDaylightAt } from "../helpers/sky";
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
  const kw = computeProducerKw(spec, ctx) * soundness(ctx.state, ctx.structure, spec, ctx.catalogue);
  ctx.structure.outputKw = Number(kw.toFixed(2));
  ctx.hexPool.generatedKw += kw;
  if (ctx.structure.tier >= 2) {
    ctx.hexPool.hasTier2Producer = true;
  }
}

/** Wear, mark and neighbours of the same kind. */
function soundness(state: WorldState, s: StructureInstance, spec: PowerProducerChannelSpec, catalogue: CatalogueData): number {
  return Math.max(0, s.integrityPct / 100) * (s.tier === 3 ? 1.6 : 1.0) * crowdingFactor(state, s, spec, catalogue);
}

/** What a producer brings on average over a day and a night: a collector of sun under a clear sky, any other as it runs now. */
export function meanProducerKw(state: WorldState, s: StructureInstance, catalogue: CatalogueData): number {
  const cell = state.cells[s.h3Index];
  const spec = catalogue.designs[s.template]?.channels.find((c) => c.type === "PowerProducer");
  if (!cell || spec?.type !== "PowerProducer") return 0;
  if (spec.kind !== "solar") return s.outputKw ?? 0;
  return clearSkyKw(spec.baseKw, cell) * meanDaylightAt(state.clock.epochMin, cell) * soundness(state, s, spec, catalogue);
}

/** What a producer brings so many hours from now: a collector of sun under a clear sky, any other as it runs now. */
export function producerKwIn(state: WorldState, s: StructureInstance, hours: number, catalogue: CatalogueData): number {
  const cell = state.cells[s.h3Index];
  const spec = catalogue.designs[s.template]?.channels.find((c) => c.type === "PowerProducer");
  if (!cell || spec?.type !== "PowerProducer") return 0;
  if (spec.kind !== "solar") return s.outputKw ?? 0;
  return clearSkyKw(spec.baseKw, cell) * daylightWhen(state.clock.epochMin + hours * 60, cell) * soundness(state, s, spec, catalogue);
}

/** What a producer of this kind, not yet built, would bring on this ground in a day of clear weather; a fire brings what it is fed. */
export function clearDayKwh(state: WorldState, cell: HexCell, spec: PowerProducerChannelSpec): number {
  if (spec.kind === "solar") return clearSkyKw(spec.baseKw, cell) * meanDaylightAt(state.clock.epochMin, cell) * 24;
  return spec.baseKw * (spec.kind === "wind" ? cell.windIndex : spec.kind === "geothermal" ? Math.max(0.25, cell.geothermalIndex) : 1) * 24;
}

function clearSkyKw(baseKw: number, cell: HexCell): number {
  const { airPurity } = cell.revivalMetrics;
  return baseKw * cell.sunlightIndex * (0.5 + 0.5 * airPurity) * (airPurity >= 0.7 ? 1.25 : 1.0);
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
  // Vapour takes the light with its acid: where cover has thinned it, the sun comes through.
  let weatherFactor = 1 - fogAcidAt(ctx.state, ctx.cell, ctx.catalogue);
  if (hasActiveWeather(ctx.state, "acid_dust_front", ctx.cell)) {
    weatherFactor *= 1 - (1 - (ctx.structure.tier === 3 ? 0.35 : 0.1)) * dustLeftAt(ctx.cell);
  } else if (hasActiveWeather(ctx.state, "thermal_inversion", ctx.cell)) {
    weatherFactor *= 1.3;
  }
  return clearSkyKw(baseKw, ctx.cell) * daylight * weatherFactor;
}

function computeWindKw(baseKw: number, ctx: ChannelContext): number {
  // The air inside a bank of fog stands still, and acid shorts what turns in it.
  if (hasActiveWeather(ctx.state, "thermal_inversion", ctx.cell) || hasActiveWeather(ctx.state, "acid_fog", ctx.cell)) {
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

/** What the haze over a cell gives in this time: more in the monsoon, and more beside living ground. */
export function condensedKg(state: WorldState, spec: WaterCondenserChannelSpec, cell: HexCell, dtHours: number): number {
  const monsoonBoost = hasActiveWeather(state, "acid_monsoon", cell) ? spec.monsoonMultiplier : 1.0;
  const nearGreen = cell.isGreenHex || cell.neighbors.some((nb) => state.cells[nb]?.isGreenHex === true);
  return spec.waterKgPerHour * dtHours * Math.max(0.25, cell.waterAvailability) * monsoonBoost * (nearGreen ? 1.5 : 1.0);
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
  const yieldKg = condensedKg(ctx.state, spec, ctx.cell, ctx.dtHours);
  addMaterial(ctx.structure.storageInventory, "fresh_water", yieldKg);
  markDirtyStructure(ctx.state, ctx.structure.structureId);
}
