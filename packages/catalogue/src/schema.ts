/**
 * Shape of the authored data. The kernel declares the types it needs (`CatalogueData`) and may
 * not import this package, so the id lists are written here as well; compilers of the callers
 * hold the two together. Objects are strict: a field nothing reads cannot come back.
 */

import * as z from "zod/mini";

const materialId = z.enum([
  "scrap_steel", "copper", "silicon_waste", "aggregate", "carbon_slag", "precision_parts", "neutralizer_chem",
  "fresh_water", "seed_moss", "seed_reed", "seed_grass", "seed_shrub", "steel_plate", "copper_wire", "circuit_board", "battery_cell", "filter_media", "fertilizer_mix",
  "spent_electrolyte", "charged_electrolyte", "acid_residue",
]);
const loadoutId = z.enum(["EXTRACTOR", "HAULER", "BUILDER", "SURVEYOR"]);
const retrofitId = z.enum(["aux_battery", "acid_plating", "solar_canopy", "high_gain_rf", "cargo_rack_ext"]);

const amount = z.number().check(z.nonnegative());
const positive = z.number().check(z.positive());
const count = z.int().check(z.positive());
const share = z.number().check(z.gte(0), z.lte(1));
const range = z.tuple([amount, positive]);
const billOfMaterials = z.partialRecord(materialId, positive);

const powerProducer = z
  .strictObject({
    type: z.literal("PowerProducer"),
    kind: z.enum(["solar", "wind", "geothermal", "fuel_burn"]),
    baseKw: positive,
    fuelMaterial: z.optional(materialId),
    fallbackFuelMaterial: z.optional(materialId),
    fuelKgPerHour: z.optional(positive),
  })
  .check(z.refine((c) => (c.kind === "fuel_burn") === (c.fuelMaterial !== undefined && c.fuelKgPerHour !== undefined), "a fuel burner, and only it, names its fuel and burn rate"));

const channel = z.discriminatedUnion("type", [
  powerProducer,
  z.strictObject({ type: z.literal("PowerStorage"), capacityKwh: positive, chargeKw: positive, dischargeKw: positive }),
  z.strictObject({ type: z.literal("Emission"), pollutantRatePerHour: positive, downwindMultiplier: positive, biomassDecayPerHour: positive }),
  z.strictObject({ type: z.literal("SoilRemediation"), soilGainPerHour: positive, chemKgPerHour: positive, waterKgPerHour: positive, powerKw: positive }),
  z.strictObject({
    type: z.literal("BiomassGrowth"), minSoilHealth: share, biomassGainPerHour: positive, waterKgPerHour: positive,
    powerKw: positive, stormHeatPowerKw: positive, offshootMinBiomass: share, offshootYieldPerHour: positive, hoodedCover: share,
  }),
  z.strictObject({ type: z.literal("DepotStorage"), capacityKg: positive, offerKm: positive }),
  z.strictObject({ type: z.literal("ShelterRetrofitBay"), bays: count, stormProtectionFactor: share, unpoweredShare: share, idlePowerKw: amount }),
  z.strictObject({ type: z.literal("RfRelay"), rangeKm: positive, upkeepKw: amount, keepsHours: positive }),
  z.strictObject({ type: z.literal("SensorPrecursor"), scanRadiusHexes: count, precursorLeadHours: positive, upkeepKw: amount }),
  z.strictObject({ type: z.literal("WaterCondenser"), waterKgPerHour: positive, monsoonMultiplier: positive, powerKw: positive }),
  z.strictObject({ type: z.literal("PowerLine"), spanKm: positive }),
  z.strictObject({
    type: z.literal("AirFilter"), spanKm: positive, idleKw: positive, loadKw: positive, reserveKwh: positive, acidPerKm: positive,
    residueKgPerHour: positive, hazeKgPerHour: positive, holdsKg: positive,
  }),
  z.strictObject({ type: z.literal("AutoDigger"), kgPerHour: positive, powerKw: positive }),
  z.strictObject({ type: z.literal("Workshop"), makes: materialId, takes: billOfMaterials, hoursPerUnit: positive, powerKw: positive, offcuts: materialId }),
]);

const design = z.strictObject({
  id: z.string(),
  name: z.string(),
  bom: billOfMaterials,
  buildMinutes: count,
  buildStages: count,
  requiresGeothermal: z.optional(z.boolean()),
  comesWithPod: z.optional(z.literal(true)),
  arrivesWith: z.optional(billOfMaterials),
  wearMult: z.optional(positive),
  channels: z.array(channel),
});

const material = z.strictObject({ id: materialId, densityKgPerUnit: positive, isBase: z.boolean(), isEatenByAcid: z.boolean() });

const loadout = z.strictObject({
  id: loadoutId, dryMassKg: positive, cargoCapacityKg: positive, extractSpeedMult: positive, extractWearMult: positive,
  buildSpeedMult: positive, repairEfficiencyBonus: share, driveEfficiencyMult: positive, driveSpeedMult: positive,
  surveyRadiusHexes: count, precursorLeadHours: amount,
});

const retrofit = z.strictObject({
  id: retrofitId, bom: billOfMaterials, batteryCapDeltaKwh: amount, cargoCapDeltaKg: amount,
  stormWearMult: positive, stormPurgeMult: positive, driveSpeedMult: positive, loadedDrivePowerMult: positive,
  solarOutputW: positive, rfRangeKm: positive, rfPowerMult: positive, jamResistanceBonus: share,
});

/** A record whose every entry is filed under its own id. */
function filed<T extends z.ZodMiniType<Readonly<Record<string, { readonly id: string }>>>>(schema: T) {
  return schema.check(z.refine((entries) => Object.entries(entries).every(([key, entry]) => entry.id === key), "every entry is filed under its own id"));
}

export const catalogueSchema = z.strictObject({
  materials: filed(z.record(materialId, material)),
  loadouts: filed(z.record(loadoutId, loadout)),
  retrofits: filed(z.record(retrofitId, retrofit)),
  designs: filed(z.record(z.string(), design)),
  greenHexThresholds: z.strictObject({ soilHealth: share, biomass: share, airPurity: share, clusterMinSize: count, clusterMinBiomass: share }),
  power: z.strictObject({
    idleKw: positive, sealedKw: positive, restartKwh: positive, crowding: share, plugKw: positive, sosEveryMin: positive,
    electrolyte: z.strictObject({ kwhPerKg: positive, fillKw: positive, fillShare: share, leakPerDay: share }) }),
  ground: z.strictObject({ depthEffort: positive, springKgPerHour: positive, springFullKg: positive, filterPerKm: positive, mixedKindBonus: share, airPerHour: positive, filteredAir: share }),
  wear: z.strictObject({
    structurePctPerHour: positive, hullPctPerHour: positive, sealedHullFactor: share, stormFactor: positive, livingGroundFactor: share,
    wreckLastsHours: positive, repairSteelShare: share, hullSteelKgPerPct: positive, recoveredShare: share, dismantleMinPerKg: positive,
    forcedKgPerJob: positive, traceLastsHours: positive,
  }),
  residue: z.strictObject({ leachKgPerHour: positive, soilPerKg: positive, tailingsPerKg: positive, boundPerChemKg: positive, bindKgPerHour: positive }),
  fog: z.strictObject({
    firstDelayHours: range, everyHours: range, radiusKm: range, depthM: range, kmPerHour: range, approachKm: range, apartKm: positive, missKm: positive, closesInKm: positive, sightKm: positive,
    hullPctPerHour: positive, sealedFactor: share, filmPerHour: positive, filmHullPctPerHour: positive, washWaterKg: positive,
    structurePctPerHour: positive, openGoodsLossPerHour: share, coverLossPerHour: share,
  }),
});

const skill = z.strictObject({
  name: z.string(),
  description: z.string(),
  parameters: z.strictObject({
    type: z.literal("object"),
    /** JSON Schema of each argument, published to agents exactly as written. */
    properties: z.record(z.string(), z.unknown()),
    required: z.optional(z.array(z.string())),
    additionalProperties: z.boolean(),
  }),
});

const preset = z.array(z.string());

export const toolsSchema = z
  .strictObject({ presets: z.strictObject({ basic: preset, standard: preset }), skills: z.array(skill) })
  .check(
    z.refine(({ presets, skills }) => [...presets.basic, ...presets.standard].every((name) => skills.some((s) => s.name === name)), "a preset names a missing skill"),
    z.refine(({ presets }) => presets.basic.every((name) => presets.standard.includes(name)), "standard holds all of basic"),
  );
