import { isRevivedCell } from "./cell-state.js";
import type { AuxRetrofitId, LoadoutId, MapHexCell, PoiKind, StructureView, UnitView, WeatherKind } from "./types.js";

const BIOME_LABEL: Readonly<Record<string, string>> = {
  acid_bay_channel: "Acid Bay Channel",
  sulfate_coastal_hardpan: "Coastal Hardpan",
  scoured_ridge_hardpan: "Scoured Ridge",
  coastal_urban_slag: "Urban Slag Ruins",
  alkaline_serpentine_ridge: "Serpentine Ridge",
  petrochemical_slag: "Refinery Slag Basin",
  geothermal_badlands: "Geothermal Badlands",
  east_refinery_slag: "East Refinery Slag",
  south_cleanroom_ruin: "Cleanroom Ruins",
  west_alkaline_ridge: "Alkaline Ridge",
};

const POI_LABEL: Readonly<Record<PoiKind, string>> = {
  bio_vault: "Cryo Bio-Vault",
  geothermal_vent: "Geothermal Vent",
  clean_spring: "Clean Spring",
  tech_ruin: "Pre-Exodus Ruin",
  urban_ruin: "Urban Ruin",
  refinery_slag: "Refinery Slag Yard",
  fordable_ruin: "Bridge Ford",
  black_box: "Black Box Recorder",
  alkaline_ridge: "Alkaline Outcrop",
  debris_crater: "Orbital Debris Crater",
};

const STRUCTURE_LABEL: Readonly<Record<StructureView["template"], string>> = {
  solar_pad: "Solar Array",
  slag_burner: "Slag Burner",
  geothermal_tap: "Geothermal Tap",
  wind_turbine: "Wind Turbine",
  battery_bank: "Battery Bank",
  radio_relay: "Radio Relay",
  soil_neutralizer: "Soil Neutralizer",
  seed_bed: "Seed Bed",
  shelter_repair_bay: "Repair Shelter",
  storage_depot: "Supply Depot",
  sensor_mast: "Sensor Mast",
  water_condenser: "Water Condenser",
};

const MATERIAL_LABEL: Readonly<Record<string, string>> = {
  scrap_steel: "Scrap Steel",
  copper: "Copper",
  silicon_waste: "Silicon Scrap",
  aggregate: "Aggregate",
  carbon_slag: "Carbon Slag",
  precision_parts: "Precision Parts",
  neutralizer_chem: "Neutralizer",
  fresh_water: "Fresh Water",
  bio_sample: "Bio Samples",
};

const RETROFIT_LABEL: Readonly<Record<AuxRetrofitId, string>> = {
  aux_battery: "Aux Battery Pack",
  acid_plating: "Acid-Shield Plating",
  solar_canopy: "Solar Canopy",
  high_gain_rf: "High-Gain Antenna",
  cargo_rack_ext: "Cargo Rack",
};

export const LOADOUT_LABEL: Readonly<Record<LoadoutId, string>> = {
  SURVEYOR: "Surveyor",
  EXTRACTOR: "Extractor",
  HAULER: "Hauler",
  BUILDER: "Builder",
};

export function formatBiome(biome: string): string {
  return BIOME_LABEL[biome] ?? biome.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export function formatPoi(kind: PoiKind): string {
  return POI_LABEL[kind];
}

export function formatStructure(template: StructureView["template"]): string {
  return STRUCTURE_LABEL[template];
}

export function formatMaterial(mat: string): string {
  return MATERIAL_LABEL[mat] ?? mat.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export function formatRetrofit(id: AuxRetrofitId | null): string {
  return id ? RETROFIT_LABEL[id] : "Open Slot";
}

export type DayPart = "Night" | "Dawn" | "Day" | "Dusk";

/** The sun is up from 06:00 to 18:00 (`0.25..0.75`), as in the kernel's solar angle. */
export function dayPart(dayPhase: number): DayPart {
  if (dayPhase < 0.21 || dayPhase >= 0.79) return "Night";
  if (dayPhase < 0.29) return "Dawn";
  return dayPhase < 0.71 ? "Day" : "Dusk";
}

export function isSunUp(dayPhase: number): boolean {
  return dayPhase >= 0.25 && dayPhase < 0.75;
}

export function formatWeather(weather: WeatherKind): string {
  if (weather === "acid_dust_front") return "Acid Dust";
  if (weather === "acid_monsoon") return "Acid Monsoon";
  if (weather === "thermal_inversion") return "Thermal Haze";
  return "Clear";
}

export function formatLandmark(cell: MapHexCell | undefined): string {
  if (!cell) return "SF Bay Sector";
  if (!cell.explored) return "Uncharted Ground";
  if (cell.poi) return formatPoi(cell.poi.kind);
  if (cell.fordableRuin) return "Bridge Ford";
  if (cell.isWater) return "Acid Bay Channel";
  if (isRevivedCell(cell)) return "Revived Grove";
  return formatBiome(cell.biome);
}

/** Who runs a node. The raw id is an account name, so it never reaches the screen. */
export function formatNode(nodeId: string, units: readonly UnitView[]): string {
  return units.find((u) => u.nodeId === nodeId)?.sponsorTag ?? "Another node";
}

/** The clock part of a "Day 2 14:20" label, for lists where the day is obvious. */
export function clockOf(epochLabel: string): string {
  return /\d{1,2}:\d{2}/.exec(epochLabel)?.[0] ?? epochLabel;
}

export function formatCoords(lat: number, lon: number): string {
  return `${Math.abs(lat).toFixed(3)}°${lat >= 0 ? "N" : "S"}, ${Math.abs(lon).toFixed(3)}°${lon >= 0 ? "E" : "W"}`;
}

const HUMAN_TERM_RULES: readonly (readonly [RegExp, string])[] = [
  [/\bacid_dust_front\b/gi, "Acid Dust Storm"],
  [/\bacid_monsoon\b/gi, "Acid Monsoon"],
  [/\bthermal_inversion\b/gi, "Thermal Haze"],
  [/\bsolar_pad\b/gi, "Solar Array"],
  [/\bshelter_repair_bay\b|\bshelter_bay\b/gi, "Repair Shelter"],
  [/\bwind_turbine\b/gi, "Wind Turbine"],
  [/\bslag_burner\b/gi, "Slag Burner"],
  [/\bsoil_neutralizer\b/gi, "Soil Neutralizer"],
  [/\bwater_condenser\b/gi, "Water Condenser"],
  [/\bbattery_bank\b/gi, "Battery Bank"],
  [/\bstorage_depot\b/gi, "Supply Depot"],
  [/\bradio_relay\b/gi, "Radio Relay"],
  [/\bsensor_mast\b/gi, "Sensor Mast"],
  [/\bgeothermal_tap\b/gi, "Geothermal Tap"],
  [/\bseed_bed\b/gi, "Seed Bed"],
  [/\bbio_vault\b/gi, "Bio-Vault"],
  [/\bbio_samples\b/gi, "bio samples"],
  [/\burban_ruin\b/gi, "Urban Ruin"],
  [/\bscrap_steel\b/gi, "Steel"],
  [/\bsilicon_waste\b/gi, "Silicon"],
  [/\bprecision_parts\b|\bpp\b/gi, "Precision Parts"],
  [/\bbatt\s*(\d+(?:\.\d+)?)%/gi, "$1% battery"],
  [/\bsteel\s*(\d+)\b/gi, "$1 kg Steel"],
  [/\bFe:?(\d+)\b/g, "$1 kg Steel"],
  [/\bCu:?(\d+)\b/g, "$1 kg Copper"],
  [/\bSi:?(\d+)\b/g, "$1 kg Silicon"],
  [/\bagg:?(\d+)\b/gi, "$1 kg Aggregate"],
  [/\bH2O:?(\d+)\b/gi, "$1 L Water"],
  [/(?<=[a-z])_(?=[a-z])/g, " "],
];

export function humanizeAgentText(raw: string): string {
  let out = raw
    .replace(/^[A-Z]+-\d+\s*(?:->\s*[A-Z0-9,\s-]+)?\s*(?:@?(?:h3:)?[0-9a-f]{7,15})?\s*:\s*/i, "")
    .replace(/(?:@)?\b(?:h3:)?8821626457fffff\b|@57fffff\b|\b57fffff\b/gi, " @ basecamp")
    .replace(/(?:@)?\b(?:h3:)?8821626447fffff\b|@47fffff\b|\b47fffff\b/gi, " @ the Bio-Vault")
    .replace(/(?:@)?\b(?:h3:)?8821626467fffff\b|@67fffff\b|\b67fffff\b/gi, " @ north ridge")
    .replace(/(?:@)?\b(?:h3:)?8821626[0-9a-f]{8}\b|@[0-9a-f]{6,10}\b|\b[0-9a-f]{7}f{0,2}\b/gi, " @ nearby site")
    .replace(/^\s*@\s*/, "")
    .replace(/\bstr_\d+\s*/gi, "")
    .replace(/\s*->\s*/g, " → ")
    .replace(/\(\s*\)/g, "");
  for (const [re, replacement] of HUMAN_TERM_RULES) out = out.replace(re, replacement);
  return out.replace(/\s{2,}/g, " ").trim();
}
