import {
  addMaterial,
  clamp,
  getMaterialQty,
  hasActiveWeather,
  markDirtyCell,
  markDirtyStructure,
} from "../helpers/state-utils";
import { dustLeftAt } from "../helpers/air-filter";
import { cutCover, sow } from "../helpers/living-cover";
import { SEEDS } from "../types/index";
import type {
  BiomassGrowthChannelSpec,
  EmissionChannelSpec,
  HexCell,
  SoilRemediationChannelSpec,
} from "../types/index";
import { countHexMaterial, drawHexMaterial } from "./power-channels";
import type { ChannelContext } from "./registry";

export function handleEmission(
  spec: EmissionChannelSpec,
  ctx: ChannelContext,
): void {
  if (!ctx.structure.activeBurnFuel) {
    return;
  }
  const inversionMult = hasActiveWeather(ctx.state, "thermal_inversion", ctx.cell) ? 2.0 : 1.0;
  const throttle = (ctx.structure.throttlePct ?? 100) / 100;
  const pollutantDelta = spec.pollutantRatePerHour * ctx.dtHours * throttle;
  const biomassDecayDelta = spec.biomassDecayPerHour * ctx.dtHours * throttle;

  ctx.cell.revivalMetrics.airPurity = clamp(
    ctx.cell.revivalMetrics.airPurity - pollutantDelta * inversionMult,
    0,
    1,
  );
  cutCover(ctx.cell, biomassDecayDelta * 0.5 * inversionMult);
  markDirtyCell(ctx.state, ctx.cell.h3Index);

  ctx.hexPool.emissions.push({
    sourceStructureId: ctx.structure.structureId,
    ownerAgentId: ctx.structure.ownerAgentId,
    originH3: ctx.cell.h3Index,
    pollutantDelta,
    downwindMultiplier: spec.downwindMultiplier,
    biomassDecayDelta,
  });
}

/** Nothing is left here for the lime to bind. */
export function isNeutral(cell: HexCell): boolean {
  return cell.revivalMetrics.soilHealth >= 0.9 && cell.tailingsLoad <= 0;
}

export function handleSoilRemediation(
  spec: SoilRemediationChannelSpec,
  ctx: ChannelContext,
): void {
  if (!hasPowerFor(spec.powerKw, ctx) || isNeutral(ctx.cell)) {
    return;
  }
  const tailingsPenalty = ctx.cell.tailingsLoad > 0.05 ? 3.0 : 1.0;
  const chemNeed = spec.chemKgPerHour * ctx.dtHours * tailingsPenalty;
  const waterNeed = spec.waterKgPerHour * ctx.dtHours * tailingsPenalty;
  // The process stops when either runs out, so neither is ever wasted on its own.
  const eff = Math.min(1, countHexMaterial(ctx, "neutralizer_chem") / chemNeed, countHexMaterial(ctx, "fresh_water") / waterNeed);
  if (eff <= 0.01) {
    return;
  }
  drawHexMaterial(ctx, "neutralizer_chem", chemNeed * eff);
  drawHexMaterial(ctx, "fresh_water", waterNeed * eff);
  ctx.hexPool.demandKw += spec.powerKw;
  ctx.cell.tailingsLoad = clamp(ctx.cell.tailingsLoad - 0.1 * eff, 0, 1);
  const soilGain = spec.soilGainPerHour * ctx.dtHours * eff;
  ctx.cell.revivalMetrics.soilHealth = clamp(
    ctx.cell.revivalMetrics.soilHealth + soilGain,
    0,
    1,
  );
  ctx.cell.revivedByNodeId = ctx.structure.ownerNodeId;
  markDirtyCell(ctx.state, ctx.cell.h3Index);
  if (ctx.structure.tier >= 2) {
    splashSoilToNeighbors(ctx, soilGain * 0.25);
  }
}

function splashSoilToNeighbors(ctx: ChannelContext, delta: number): void {
  for (const nbH3 of ctx.cell.neighbors) {
    const nb = ctx.state.cells[nbH3];
    if (!nb || nb.isWater) {
      continue;
    }
    nb.revivalMetrics.soilHealth = clamp(nb.revivalMetrics.soilHealth + delta, 0, 1);
    if (!nb.revivedByNodeId) {
      nb.revivedByNodeId = ctx.structure.ownerNodeId;
    }
    markDirtyCell(ctx.state, nb.h3Index);
  }
}

export function handleBiomassGrowth(
  spec: BiomassGrowthChannelSpec,
  ctx: ChannelContext,
): void {
  if (ctx.cell.revivalMetrics.soilHealth < spec.minSoilHealth) {
    return;
  }
  if (!sowWhatLiesHere(ctx)) {
    return;
  }
  const storm = hasActiveWeather(ctx.state, "acid_dust_front", ctx.cell);
  const dust = storm ? dustLeftAt(ctx.cell) : 0;
  const powerNeed = spec.powerKw + (spec.stormHeatPowerKw - spec.powerKw) * dust;
  if (!hasPowerFor(powerNeed, ctx)) {
    if (storm) {
      cutCover(ctx.cell, 0.02 * dust * ctx.dtHours, spec.hoodedCover);
      markDirtyCell(ctx.state, ctx.cell.h3Index);
    }
    return;
  }
  const waterNeed = spec.waterKgPerHour * ctx.dtHours;
  const waterPulled = drawHexMaterial(ctx, "fresh_water", waterNeed);
  if (waterPulled < waterNeed * 0.25) {
    return;
  }
  ctx.hexPool.demandKw += powerNeed;
  const airFactor = Math.max(0.2, ctx.cell.revivalMetrics.airPurity);
  const gain = spec.biomassGainPerHour * ctx.dtHours * airFactor * (waterPulled / waterNeed);
  ctx.cell.revivalMetrics.biomass = clamp(ctx.cell.revivalMetrics.biomass + gain, 0, 1);
  ctx.cell.revivedByNodeId = ctx.structure.ownerNodeId;
  markDirtyCell(ctx.state, ctx.cell.h3Index);
  if (ctx.structure.tier >= 2) {
    splashBiomassToNeighbors(ctx, spec.minSoilHealth, gain * 0.25);
  }
  advanceBioSampleOffshoot(spec, ctx);
}

function splashBiomassToNeighbors(
  ctx: ChannelContext,
  minSoilHealth: number,
  delta: number,
): void {
  for (const nbH3 of ctx.cell.neighbors) {
    const nb = ctx.state.cells[nbH3];
    if (!nb || nb.isWater || nb.revivalMetrics.soilHealth < minSoilHealth) {
      continue;
    }
    nb.revivalMetrics.biomass = clamp(nb.revivalMetrics.biomass + delta, 0, 1);
    sow(nb, ctx.cell.flora ?? []);
    if (!nb.revivedByNodeId) {
      nb.revivedByNodeId = ctx.structure.ownerNodeId;
    }
    markDirtyCell(ctx.state, nb.h3Index);
  }
}

/** One capsule of every kind that does not grow here yet; false while nothing does. */
function sowWhatLiesHere(ctx: ChannelContext): boolean {
  for (const seed of SEEDS) {
    if (ctx.cell.flora?.includes(seed) || countHexMaterial(ctx, seed) < 1) continue;
    drawHexMaterial(ctx, seed, 1);
    sow(ctx.cell, [seed]);
    markDirtyCell(ctx.state, ctx.cell.h3Index);
    markDirtyStructure(ctx.state, ctx.structure.structureId);
  }
  return ctx.cell.flora !== undefined;
}

function advanceBioSampleOffshoot(
  spec: BiomassGrowthChannelSpec,
  ctx: ChannelContext,
): void {
  if (ctx.cell.revivalMetrics.biomass < spec.offshootMinBiomass) {
    return;
  }
  ctx.structure.offshootProgressHours += ctx.dtHours * spec.offshootYieldPerHour;
  if (ctx.structure.offshootProgressHours >= 1.0) {
    ctx.structure.offshootProgressHours -= 1.0;
    const held = ctx.structure.storageInventory;
    const [scarcest = "seed_moss"] = [...(ctx.cell.flora ?? [])].sort((a, b) => getMaterialQty(held, a) - getMaterialQty(held, b));
    addMaterial(held, scarcest, 1);
    markDirtyStructure(ctx.state, ctx.structure.structureId);
  }
}

function hasPowerFor(powerKw: number, ctx: ChannelContext): boolean {
  const availKw =
    ctx.hexPool.generatedKw +
    ctx.hexPool.storageAvailableKwh / Math.max(ctx.dtHours, 0.001) -
    ctx.hexPool.demandKw;
  return availKw >= powerKw;
}
