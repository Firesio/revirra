import type {
  AgentUnit,
  CatalogueData,
  MaterialRecord,
} from "../types/index";
import { ALL_MATERIALS } from "../types/index";

export interface EffectiveChassisStats {
  readonly dryPlusRetrofitMassKg: number;
  readonly cargoMassKg: number;
  readonly totalMassKg: number;
  readonly cargoCapacityKg: number;
  readonly cargoPct: number;
  readonly batteryMaxKwh: number;
  readonly batteryPct: number;
  readonly driveSpeedMs: number;
  readonly drivePowerKw: number;
  readonly stormWearMult: number;
  readonly stormPurgeMult: number;
  readonly solarPeakW: number;
  readonly rfRangeKm: number;
  readonly rfPowerMult: number;
  readonly jamResistanceBonus: number;
  readonly extractSpeedMult: number;
  readonly extractWearMult: number;
  readonly buildSpeedMult: number;
  readonly repairEfficiencyBonus: number;
  readonly structuralMarginBonus: number;
  readonly surveyRadiusHexes: number;
  readonly precursorLeadHours: number;
}

export function computeMaterialMassKg(
  record: MaterialRecord,
  catalogue: CatalogueData,
): number {
  let total = 0;
  for (const id of ALL_MATERIALS) {
    const qty = record[id];
    if (qty !== undefined && qty > 0) {
      total += qty * catalogue.materials[id].densityKgPerUnit;
    }
  }
  return total;
}

export function computeChassisStats(
  agent: AgentUnit,
  catalogue: CatalogueData,
): EffectiveChassisStats {
  const loadout = catalogue.loadouts[agent.loadout];
  const mods = accumulateRetrofits(agent, catalogue);
  const cargoMassKg = computeMaterialMassKg(agent.inventory, catalogue);
  const dryPlusRetrofitMassKg = loadout.dryMassKg + mods.massDeltaKg;
  const totalMassKg = dryPlusRetrofitMassKg + cargoMassKg;
  const cargoCapacityKg = loadout.cargoCapacityKg + mods.cargoCapDeltaKg;
  const batteryMaxKwh = 12.0 + mods.batteryCapDeltaKwh;
  const massFactor = totalMassKg / 380;
  const loadedMult = cargoMassKg > 0 ? mods.loadedDrivePowerMult : 1.0;

  return {
    dryPlusRetrofitMassKg,
    cargoMassKg,
    totalMassKg,
    cargoCapacityKg,
    cargoPct: cargoCapacityKg > 0 ? (cargoMassKg / cargoCapacityKg) * 100 : 0,
    batteryMaxKwh,
    batteryPct:
      batteryMaxKwh > 0 ? (agent.chassis.batteryKwh / batteryMaxKwh) * 100 : 0,
    driveSpeedMs: 0.5 * loadout.driveSpeedMult * mods.driveSpeedMult,
    drivePowerKw: (0.35 * massFactor * loadedMult) / loadout.driveEfficiencyMult,
    stormWearMult: mods.stormWearMult,
    stormPurgeMult: mods.stormPurgeMult,
    solarPeakW: mods.solarPeakW,
    rfRangeKm: mods.rfRangeKm,
    rfPowerMult: mods.rfPowerMult,
    jamResistanceBonus: mods.jamResistanceBonus,
    extractSpeedMult: loadout.extractSpeedMult,
    extractWearMult: loadout.extractWearMult,
    buildSpeedMult: loadout.buildSpeedMult,
    repairEfficiencyBonus: loadout.repairEfficiencyBonus,
    structuralMarginBonus: loadout.structuralMarginBonus,
    surveyRadiusHexes: loadout.surveyRadiusHexes,
    precursorLeadHours: loadout.precursorLeadHours,
  };
}

interface RetrofitAccumulator {
  massDeltaKg: number;
  batteryCapDeltaKwh: number;
  cargoCapDeltaKg: number;
  stormWearMult: number;
  stormPurgeMult: number;
  driveSpeedMult: number;
  loadedDrivePowerMult: number;
  solarPeakW: number;
  rfRangeKm: number;
  rfPowerMult: number;
  jamResistanceBonus: number;
}

function accumulateRetrofits(
  agent: AgentUnit,
  catalogue: CatalogueData,
): RetrofitAccumulator {
  const acc: RetrofitAccumulator = {
    massDeltaKg: 0,
    batteryCapDeltaKwh: 0,
    cargoCapDeltaKg: 0,
    stormWearMult: 1.0,
    stormPurgeMult: 1.0,
    driveSpeedMult: 1.0,
    loadedDrivePowerMult: 1.0,
    solarPeakW: 150,
    rfRangeKm: 6.0,
    rfPowerMult: 1.0,
    jamResistanceBonus: 0,
  };
  for (const modId of agent.auxRetrofits) {
    if (!modId) {
      continue;
    }
    const spec = catalogue.retrofits[modId];
    acc.massDeltaKg += spec.massDeltaKg;
    acc.batteryCapDeltaKwh += spec.batteryCapDeltaKwh;
    acc.cargoCapDeltaKg += spec.cargoCapDeltaKg;
    acc.stormWearMult *= spec.stormWearMult;
    acc.stormPurgeMult *= spec.stormPurgeMult;
    acc.driveSpeedMult *= spec.driveSpeedMult;
    acc.loadedDrivePowerMult *= spec.loadedDrivePowerMult;
    acc.solarPeakW = Math.max(acc.solarPeakW, spec.solarOutputW);
    acc.rfRangeKm = Math.max(acc.rfRangeKm, spec.rfRangeKm);
    acc.rfPowerMult *= spec.rfPowerMult;
    acc.jamResistanceBonus += spec.jamResistanceBonus;
  }
  return acc;
}
