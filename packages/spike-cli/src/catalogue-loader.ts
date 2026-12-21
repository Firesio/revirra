import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  ALL_MATERIALS,
  DEFAULT_CATALOGUE,
  LOADOUT_IDS,
  RETROFIT_IDS,
  type CatalogueData,
  type EffectChannelSpec,
  type LoadoutId,
  type LoadoutSpec,
  type MaterialId,
  type MaterialRecord,
  type MaterialSpec,
  type RetrofitId,
  type RetrofitSpec,
  type StructureDesignSpec,
} from "@revirra/kernel";
import { isRecord, readNumber, readString } from "./guards.ts";

export interface LoadedSpikePack {
  readonly packId: string;
  readonly sectorId: string;
  readonly durationMinHours: number;
  readonly durationMaxHours: number;
  readonly targetHexCount: number;
  readonly windDirectionDeg: number;
  readonly windSpeedMs: number;
  readonly eventIds: readonly string[];
  readonly unitRosterCount: number;
  readonly directiveTemplatesCount: number;
}

export interface LoadedCatalogueBundle {
  readonly catalogue: CatalogueData;
  readonly designIds: readonly string[];
  readonly eventIds: readonly string[];
  readonly spikePack: LoadedSpikePack;
}

function readJsonRecord(filePath: string): Record<string, unknown> {
  const parsed: unknown = JSON.parse(readFileSync(filePath, "utf8"));
  return isRecord(parsed) ? parsed : {};
}

function resolveCatalogueDir(customDir?: string): string {
  if (customDir !== undefined && customDir.length > 0) {
    return resolve(customDir);
  }
  const here = dirname(fileURLToPath(import.meta.url));
  return resolve(here, "../../../world-data/catalogue");
}

function findMaterialId(raw: unknown): MaterialId | undefined {
  if (typeof raw !== "string") return undefined;
  return ALL_MATERIALS.find((m) => m === raw);
}

function findLoadoutId(raw: unknown): LoadoutId | undefined {
  if (typeof raw !== "string") return undefined;
  return LOADOUT_IDS.find((l) => l === raw);
}

function findRetrofitId(raw: unknown): RetrofitId | undefined {
  if (typeof raw !== "string") return undefined;
  return RETROFIT_IDS.find((r) => r === raw);
}

function parseMaterialRecord(raw: unknown): MaterialRecord {
  const out: MaterialRecord = {};
  if (!isRecord(raw)) return out;
  for (const [key, val] of Object.entries(raw)) {
    const id = findMaterialId(key);
    if (id !== undefined && typeof val === "number" && Number.isFinite(val)) {
      out[id] = val;
    }
  }
  return out;
}

function loadMaterials(dir: string): Record<MaterialId, MaterialSpec> {
  const result: Record<MaterialId, MaterialSpec> = { ...DEFAULT_CATALOGUE.materials };
  const doc = readJsonRecord(join(dir, "materials.json"));
  const items = Array.isArray(doc["materials"]) ? doc["materials"] : [];
  for (const entry of items) {
    if (!isRecord(entry)) continue;
    const id = findMaterialId(entry["id"]);
    if (id === undefined) continue;
    const density = readNumber(entry, "density_kg_per_unit") ?? result[id].densityKgPerUnit;
    const isBase = readString(entry, "tier") !== "derived";
    result[id] = { id, densityKgPerUnit: density, isBase };
  }
  return result;
}

function loadLoadouts(dir: string): Record<LoadoutId, LoadoutSpec> {
  const result: Record<LoadoutId, LoadoutSpec> = { ...DEFAULT_CATALOGUE.loadouts };
  const doc = readJsonRecord(join(dir, "loadouts.json"));
  const items = Array.isArray(doc["loadouts"]) ? doc["loadouts"] : [];
  for (const entry of items) {
    if (!isRecord(entry)) continue;
    const id = findLoadoutId(entry["id"]);
    if (id === undefined) continue;
    const m = isRecord(entry["multipliers"]) ? entry["multipliers"] : {};
    const base = result[id];
    result[id] = {
      id,
      dryMassKg: readNumber(entry, "total_dry_mass_kg") ?? base.dryMassKg,
      cargoCapacityKg: readNumber(entry, "cargo_capacity_kg") ?? base.cargoCapacityKg,
      extractSpeedMult: readNumber(m, "extraction_mult") ?? base.extractSpeedMult,
      extractWearMult: readNumber(m, "cutter_wear_mult") ?? base.extractWearMult,
      buildSpeedMult: readNumber(m, "build_speed_mult") ?? base.buildSpeedMult,
      repairEfficiencyBonus: readNumber(m, "repair_material_efficiency_bonus") ?? base.repairEfficiencyBonus,
      structuralMarginBonus: readNumber(m, "structural_margin_bonus") ?? base.structuralMarginBonus,
      driveEfficiencyMult: readNumber(m, "grade_efficiency_mult") ?? base.driveEfficiencyMult,
      driveSpeedMult: readNumber(m, "speed_mult") ?? base.driveSpeedMult,
      surveyRadiusHexes: readNumber(m, "survey_radius_hexes") ?? base.surveyRadiusHexes,
      precursorLeadHours: readNumber(m, "precursor_lead_hours_max") ?? base.precursorLeadHours,
    };
  }
  return result;
}

function loadRetrofits(dir: string): Record<RetrofitId, RetrofitSpec> {
  const result: Record<RetrofitId, RetrofitSpec> = { ...DEFAULT_CATALOGUE.retrofits };
  const doc = readJsonRecord(join(dir, "retrofits.json"));
  const items = Array.isArray(doc["retrofits"]) ? doc["retrofits"] : [];
  for (const entry of items) {
    if (!isRecord(entry)) continue;
    const id = findRetrofitId(entry["id"]);
    if (id === undefined) continue;
    const m = isRecord(entry["modifiers"]) ? entry["modifiers"] : {};
    const base = result[id];
    result[id] = {
      id,
      bom: parseMaterialRecord(entry["bom"]),
      massDeltaKg: readNumber(m, "chassis_mass_delta_kg") ?? base.massDeltaKg,
      batteryCapDeltaKwh: readNumber(m, "battery_cap_delta_kwh") ?? base.batteryCapDeltaKwh,
      cargoCapDeltaKg: readNumber(m, "cargo_capacity_delta_kg") ?? base.cargoCapDeltaKg,
      stormWearMult: readNumber(m, "storm_hull_wear_mult") ?? base.stormWearMult,
      stormPurgeMult: readNumber(m, "storm_purge_draw_mult") ?? base.stormPurgeMult,
      driveSpeedMult: readNumber(m, "drive_speed_mult") ?? base.driveSpeedMult,
      loadedDrivePowerMult: readNumber(m, "loaded_drive_power_mult") ?? base.loadedDrivePowerMult,
      solarOutputW: readNumber(m, "solar_peak_total_w") ?? base.solarOutputW,
      rfRangeKm: readNumber(m, "rf_range_km_override") ?? base.rfRangeKm,
      rfPowerMult: readNumber(m, "radio_power_draw_mult") ?? base.rfPowerMult,
      jamResistanceBonus: readNumber(m, "jam_resistance_bonus") ?? base.jamResistanceBonus,
    };
  }
  return result;
}

function mapPowerOrEmissionChannel(raw: Record<string, unknown>): EffectChannelSpec | null {
  const kind = readString(raw, "type");
  if (kind === "PowerProducer") {
    const pk = readString(raw, "kind");
    const prodKind =
      pk === "solar" || pk === "wind" || pk === "geothermal" || pk === "fuel_burn" ? pk : "solar";
    return {
      type: "PowerProducer",
      kind: prodKind,
      baseKw: readNumber(raw, "rated_kw") ?? 2.0,
      fuelMaterial: findMaterialId(raw["fuel_material"]),
      fallbackFuelMaterial: Array.isArray(raw["alternate_fuel_materials"]) ? "bio_sample" : undefined,
      fuelKgPerHour: readNumber(raw, "fuel_kg_per_hour_at_rated"),
    };
  }
  if (kind === "PowerStorage") {
    return {
      type: "PowerStorage",
      capacityKwh: readNumber(raw, "capacity_kwh") ?? 40,
      chargeKw: readNumber(raw, "charge_kw") ?? 6,
      dischargeKw: readNumber(raw, "discharge_kw") ?? 8,
    };
  }
  if (kind === "Emission") {
    return {
      type: "Emission",
      pollutantRatePerHour: Math.abs(readNumber(raw, "air_purity_delta_per_hour_local") ?? 0.045),
      downwindMultiplier: readNumber(raw, "downwind_multiplier") ?? 3.0,
      biomassDecayPerHour: Math.abs(readNumber(raw, "biomass_damage_per_hour_downwind") ?? 0.03),
    };
  }
  return null;
}

function mapBiosphereChannel(raw: Record<string, unknown>): EffectChannelSpec | null {
  const kind = readString(raw, "type");
  const inputs = isRecord(raw["inputs_per_hour"]) ? raw["inputs_per_hour"] : {};
  if (kind === "SoilRemediation") {
    return {
      type: "SoilRemediation",
      soilGainPerHour: readNumber(raw, "soil_health_delta_per_hour") ?? 0.04,
      chemKgPerHour: readNumber(inputs, "neutralizer_chem") ?? 6,
      waterKgPerHour: readNumber(inputs, "fresh_water") ?? 8,
      powerKw: readNumber(raw, "power_draw_kw") ?? 1.0,
    };
  }
  if (kind === "BiomassGrowth") {
    const offshootHrs = readNumber(raw, "bio_sample_offshoot_hours") ?? 36;
    return {
      type: "BiomassGrowth",
      minSoilHealth: readNumber(raw, "min_soil_health") ?? 0.5,
      biomassGainPerHour: readNumber(raw, "biomass_delta_per_hour") ?? 0.022,
      waterKgPerHour: readNumber(inputs, "fresh_water") ?? 6,
      powerKw: readNumber(raw, "power_draw_kw") ?? 0.55,
      stormHeatPowerKw: readNumber(raw, "storm_heating_kw") ?? 1.4,
      offshootMinBiomass: readNumber(raw, "mature_biomass_threshold") ?? 0.8,
      offshootYieldPerHour: offshootHrs > 0 ? 1 / offshootHrs : 0.03,
    };
  }
  if (kind === "WaterSupply" || kind === "WaterCondenser") {
    return {
      type: "WaterCondenser",
      waterKgPerHour: readNumber(raw, "base_yield_kg_per_hour") ?? 15,
      monsoonMultiplier: readNumber(raw, "monsoon_yield_mult") ?? 2.2,
      powerKw: readNumber(raw, "power_draw_kw") ?? 0.8,
    };
  }
  return null;
}

function mapUtilityChannel(raw: Record<string, unknown>): EffectChannelSpec | null {
  const kind = readString(raw, "type");
  if (kind === "DepotStorage") {
    return { type: "DepotStorage", capacityKg: readNumber(raw, "capacity_kg") ?? 2500 };
  }
  if (kind === "ShelterRetrofitBay") {
    return {
      type: "ShelterRetrofitBay",
      bays: readNumber(raw, "bays") ?? 2,
      stormProtectionFactor: readNumber(raw, "storm_hull_protection") ?? 0.9,
      idlePowerKw: readNumber(raw, "power_draw_kw") ?? 0.4,
    };
  }
  if (kind === "RfRelay") {
    return {
      type: "RfRelay",
      rangeKm: readNumber(raw, "horizon_km_max") ?? 35,
      upkeepKw: readNumber(raw, "power_draw_kw") ?? 0.25,
    };
  }
  if (kind === "SensorPrecursor") {
    return {
      type: "SensorPrecursor",
      scanRadiusHexes: readNumber(raw, "scan_radius_hexes") ?? 4,
      precursorLeadHours: readNumber(raw, "weather_precursor_lead_hours") ?? 12,
      forensicAttributionBonus: readNumber(raw, "sabotage_attribution_bonus") ?? 0.45,
      upkeepKw: readNumber(raw, "power_draw_kw") ?? 0.2,
    };
  }
  return null;
}

function parseDesignFile(doc: Record<string, unknown>): StructureDesignSpec | null {
  const id = readString(doc, "id");
  const name = readString(doc, "name");
  if (id === undefined || name === undefined) return null;
  const stages = Array.isArray(doc["stages"]) ? doc["stages"] : [];
  let buildMinutes = 0;
  for (const st of stages) {
    if (isRecord(st)) buildMinutes += readNumber(st, "duration_min") ?? 15;
  }
  const rawChannels = Array.isArray(doc["channels"]) ? doc["channels"] : [];
  const channels: EffectChannelSpec[] = [];
  for (const ch of rawChannels) {
    if (!isRecord(ch)) continue;
    const mapped =
      mapPowerOrEmissionChannel(ch) ?? mapBiosphereChannel(ch) ?? mapUtilityChannel(ch);
    if (mapped !== null) channels.push(mapped);
  }
  const placement = isRecord(doc["placement_constraints"]) ? doc["placement_constraints"] : {};
  const stability = isRecord(doc["stability"]) ? doc["stability"] : {};
  return {
    id,
    name,
    bom: parseMaterialRecord(doc["base_bom"]),
    buildMinutes: buildMinutes > 0 ? buildMinutes : 30,
    buildStages: stages.length > 0 ? stages.length : 2,
    requiresGeothermal: readString(placement, "required_poi") === "geothermal_vent",
    stabilityMinMargin: readNumber(stability, "min_stability_margin"),
    channels,
  };
}

function loadDesigns(dir: string): Record<string, StructureDesignSpec> {
  const designsDir = join(dir, "designs");
  const files = readdirSync(designsDir).filter((f) => f.endsWith(".json")).sort();
  const out: Record<string, StructureDesignSpec> = {};
  for (const file of files) {
    const parsed = parseDesignFile(readJsonRecord(join(designsDir, file)));
    if (parsed !== null) out[parsed.id] = parsed;
  }
  return out;
}

function loadEventIds(dir: string): string[] {
  const doc = readJsonRecord(join(dir, "events.json"));
  const items = Array.isArray(doc["events"]) ? doc["events"] : [];
  const ids: string[] = [];
  for (const item of items) {
    if (isRecord(item)) {
      const id = readString(item, "id");
      if (id !== undefined) ids.push(id);
    }
  }
  return ids;
}

function loadSpikePack(dir: string): LoadedSpikePack {
  const doc = readJsonRecord(join(dir, "packs/spike-0.json"));
  const dur = isRecord(doc["duration_hours"]) ? doc["duration_hours"] : {};
  const geo = isRecord(doc["geography"]) ? doc["geography"] : {};
  const wind = isRecord(geo["prevailing_wind"]) ? geo["prevailing_wind"] : {};
  const evs = Array.isArray(doc["scheduled_events"]) ? doc["scheduled_events"] : [];
  const eventIds = evs
    .map((e) => (isRecord(e) ? readString(e, "event_id") : undefined))
    .filter((id): id is string => id !== undefined);
  return {
    packId: readString(doc, "pack_id") ?? "spike-0",
    sectorId: readString(doc, "sector_id") ?? "spike-0-sf-corridor",
    durationMinHours: readNumber(dur, "min") ?? 48,
    durationMaxHours: readNumber(dur, "max") ?? 168,
    targetHexCount: readNumber(doc, "target_hex_count") ?? 60,
    windDirectionDeg: readNumber(wind, "direction_deg") ?? 280,
    windSpeedMs: readNumber(wind, "base_speed_m_s") ?? 9.5,
    eventIds,
    unitRosterCount: Array.isArray(doc["unit_roster"]) ? doc["unit_roster"].length : 0,
    directiveTemplatesCount: Array.isArray(doc["sponsor_directive_templates"])
      ? doc["sponsor_directive_templates"].length
      : 0,
  };
}

export function loadWorldDataCatalogue(customCatalogueDir?: string): LoadedCatalogueBundle {
  const dir = resolveCatalogueDir(customCatalogueDir);
  const designs = loadDesigns(dir);
  const catalogue: CatalogueData = {
    materials: loadMaterials(dir),
    loadouts: loadLoadouts(dir),
    retrofits: loadRetrofits(dir),
    designs,
    greenHexThresholds: DEFAULT_CATALOGUE.greenHexThresholds,
  };
  return {
    catalogue,
    designIds: Object.keys(designs).sort(),
    eventIds: loadEventIds(dir),
    spikePack: loadSpikePack(dir),
  };
}
