import type {
  LoadoutId,
  MaterialId,
  MaterialRecord,
  RetrofitId,
} from "./materials";

export type PowerProducerKind = "solar" | "wind" | "geothermal" | "fuel_burn";

export interface PowerProducerChannelSpec {
  readonly type: "PowerProducer";
  readonly kind: PowerProducerKind;
  readonly baseKw: number;
  readonly fuelMaterial?: MaterialId;
  readonly fallbackFuelMaterial?: MaterialId;
  readonly fuelKgPerHour?: number;
}

export interface PowerStorageChannelSpec {
  readonly type: "PowerStorage";
  readonly capacityKwh: number;
  readonly chargeKw: number;
  readonly dischargeKw: number;
}

export interface EmissionChannelSpec {
  readonly type: "Emission";
  readonly pollutantRatePerHour: number;
  readonly downwindMultiplier: number;
  readonly biomassDecayPerHour: number;
}

export interface SoilRemediationChannelSpec {
  readonly type: "SoilRemediation";
  readonly soilGainPerHour: number;
  readonly chemKgPerHour: number;
  readonly waterKgPerHour: number;
  readonly powerKw: number;
}

export interface BiomassGrowthChannelSpec {
  readonly type: "BiomassGrowth";
  readonly minSoilHealth: number;
  readonly biomassGainPerHour: number;
  readonly waterKgPerHour: number;
  readonly powerKw: number;
  readonly stormHeatPowerKw: number;
  readonly offshootMinBiomass: number;
  readonly offshootYieldPerHour: number;
}

export interface DepotStorageChannelSpec {
  readonly type: "DepotStorage";
  readonly capacityKg: number;
}

export interface ShelterRetrofitBayChannelSpec {
  readonly type: "ShelterRetrofitBay";
  readonly bays: number;
  readonly stormProtectionFactor: number;
  readonly idlePowerKw: number;
}

export interface RfRelayChannelSpec {
  readonly type: "RfRelay";
  readonly rangeKm: number;
  readonly upkeepKw: number;
}

export interface SensorPrecursorChannelSpec {
  readonly type: "SensorPrecursor";
  readonly scanRadiusHexes: number;
  readonly precursorLeadHours: number;
  readonly upkeepKw: number;
}

export interface WaterCondenserChannelSpec {
  readonly type: "WaterCondenser";
  readonly waterKgPerHour: number;
  readonly monsoonMultiplier: number;
  readonly powerKw: number;
}

export type EffectChannelSpec =
  | PowerProducerChannelSpec
  | PowerStorageChannelSpec
  | EmissionChannelSpec
  | SoilRemediationChannelSpec
  | BiomassGrowthChannelSpec
  | DepotStorageChannelSpec
  | ShelterRetrofitBayChannelSpec
  | RfRelayChannelSpec
  | SensorPrecursorChannelSpec
  | WaterCondenserChannelSpec;

export interface StructureDesignSpec {
  readonly id: string;
  readonly name: string;
  readonly bom: MaterialRecord;
  readonly buildMinutes: number;
  readonly buildStages: number;
  readonly requiresGeothermal?: boolean;
  readonly channels: readonly EffectChannelSpec[];
}

export interface LoadoutSpec {
  readonly id: LoadoutId;
  readonly dryMassKg: number;
  readonly cargoCapacityKg: number;
  readonly extractSpeedMult: number;
  readonly extractWearMult: number;
  readonly buildSpeedMult: number;
  readonly repairEfficiencyBonus: number;
  readonly driveEfficiencyMult: number;
  readonly driveSpeedMult: number;
  readonly surveyRadiusHexes: number;
  readonly precursorLeadHours: number;
}

export interface RetrofitSpec {
  readonly id: RetrofitId;
  /** A fitted module weighs exactly what went into it. */
  readonly bom: MaterialRecord;
  readonly batteryCapDeltaKwh: number;
  readonly cargoCapDeltaKg: number;
  readonly stormWearMult: number;
  readonly stormPurgeMult: number;
  readonly driveSpeedMult: number;
  readonly loadedDrivePowerMult: number;
  readonly solarOutputW: number;
  readonly rfRangeKm: number;
  readonly rfPowerMult: number;
  readonly jamResistanceBonus: number;
}

export interface MaterialSpec {
  readonly id: MaterialId;
  readonly densityKgPerUnit: number;
  readonly isBase: boolean;
}

export interface GreenHexThresholds {
  readonly soilHealth: number;
  readonly biomass: number;
  readonly airPurity: number;
  readonly clusterMinSize: number;
  readonly clusterMinBiomass: number;
}

/** How fast made things fade, and what it takes to keep, open or take apart one. */
export interface WearSpec {
  readonly structurePctPerHour: number;
  readonly hullPctPerHour: number;
  /** A sealed chassis wears by this much of the usual rate. */
  readonly sealedHullFactor: number;
  readonly stormFactor: number;
  readonly livingGroundFactor: number;
  readonly wreckLastsHours: number;
  /** Steel for a repair from 0 to 100 %, as a share of what the structure weighs. */
  readonly repairSteelShare: number;
  readonly hullSteelKgPerPct: number;
  /** Part of the materials that comes loose when a structure ends, whoever or whatever ended it. */
  readonly recoveredShare: number;
  readonly dismantleMinPerKg: number;
  /** Weight of steel one forcing job ruins. */
  readonly forcedKgPerJob: number;
  readonly traceLastsHours: number;
}

export interface CatalogueData {
  readonly materials: Readonly<Record<MaterialId, MaterialSpec>>;
  readonly loadouts: Readonly<Record<LoadoutId, LoadoutSpec>>;
  readonly retrofits: Readonly<Record<RetrofitId, RetrofitSpec>>;
  readonly designs: Readonly<Record<string, StructureDesignSpec>>;
  readonly greenHexThresholds: GreenHexThresholds;
  readonly wear: WearSpec;
}
