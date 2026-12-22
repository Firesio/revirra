import {
  addMaterial,
  clamp,
  hasActiveWeather,
  markDirtyCell,
  markDirtyStructure,
} from "../helpers/state-utils";
import type {
  BiomassGrowthChannelSpec,
  EmissionChannelSpec,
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
  ctx.cell.revivalMetrics.biomass = clamp(
    ctx.cell.revivalMetrics.biomass - biomassDecayDelta * 0.5 * inversionMult,
    0,
    1,
  );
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

export function handleSoilRemediation(
  spec: SoilRemediationChannelSpec,
  ctx: ChannelContext,
): void {
  if (!hasPowerFor(spec.powerKw, ctx)) {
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
  if (!ensureSeedBedSeeded(ctx)) {
    return;
  }
  const storm = hasActiveWeather(ctx.state, "acid_dust_front", ctx.cell);
  const powerNeed = storm ? spec.stormHeatPowerKw : spec.powerKw;
  if (!hasPowerFor(powerNeed, ctx)) {
    if (storm) {
      ctx.cell.revivalMetrics.biomass = clamp(
        ctx.cell.revivalMetrics.biomass - 0.02 * ctx.dtHours,
        0,
        1,
      );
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
    if (!nb.revivedByNodeId) {
      nb.revivedByNodeId = ctx.structure.ownerNodeId;
    }
    markDirtyCell(ctx.state, nb.h3Index);
  }
}

function ensureSeedBedSeeded(ctx: ChannelContext): boolean {
  if (ctx.structure.seedBedSeeded) {
    return true;
  }
  const taken = drawHexMaterial(ctx, "bio_sample", 1);
  if (taken >= 1) {
    ctx.structure.seedBedSeeded = true;
    markDirtyStructure(ctx.state, ctx.structure.structureId);
    return true;
  }
  return false;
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
    addMaterial(ctx.structure.storageInventory, "bio_sample", 1);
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
