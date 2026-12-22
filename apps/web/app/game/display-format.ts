/** Words for what the server sends as ids. Raw ids never reach the screen. */

import type { AuxRetrofitId, FrontView, GroundView, LoadoutId, PoiKind, StructureTemplate, UnitView } from "./types.js";

const BIOME_LABEL: Readonly<Record<string, string>> = {
  acid_sea: "Acid sea",
  acid_lake: "Acid lake",
  acid_river_channel: "Acid river",
  petrochemical_slag: "Refinery slag",
  alkaline_serpentine_ridge: "Serpentine ridge",
  geothermal_badlands: "Geothermal badlands",
  urban_slag: "Ruined city",
  receding_ice_field: "Receding ice",
  thawed_permafrost_flat: "Thawed permafrost",
  ashen_desert: "Ashen desert",
  scoured_ridge_hardpan: "Scoured ridge",
  dead_forest_mire: "Dead forest mire",
  sulfate_hardpan: "Sulfate hardpan",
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
  orbital_debris_crater: "Orbital Debris Crater",
  supply_drop_pod: "Supply Drop Pod",
};

const STRUCTURE_LABEL: Readonly<Record<StructureTemplate, string>> = {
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
  landing_pad: "Landing Pad",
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

export function formatStructure(template: StructureTemplate): string {
  return STRUCTURE_LABEL[template];
}

export function formatMaterial(mat: string): string {
  return MATERIAL_LABEL[mat] ?? mat.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export function formatRetrofit(id: AuxRetrofitId | null): string {
  return id ? RETROFIT_LABEL[id] : "Open Slot";
}

export function formatWeather(weather: FrontView["kind"]): string {
  if (weather === "orbital_debris_reentry") return "Falling Debris";
  if (weather === "subsurface_collapse") return "Ground Collapse";
  if (weather === "acid_dust_front") return "Acid Dust";
  if (weather === "acid_monsoon") return "Acid Monsoon";
  if (weather === "thermal_inversion") return "Thermal Haze";
  return "Clear";
}

/** What a piece of charted ground is best known for. */
export function formatGround(cell: GroundView): string {
  if (cell.living) return "Living ground";
  return cell.poi ? formatPoi(cell.poi.kind) : formatBiome(cell.biome);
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
  [/\bsolar_pad\b/gi, "solar array"],
  [/\bshelter_repair_bay\b|\bshelter_bay\b/gi, "repair shelter"],
  [/\bwind_turbine\b/gi, "wind turbine"],
  [/\bslag_burner\b/gi, "slag burner"],
  [/\bsoil_neutralizer\b/gi, "soil neutralizer"],
  [/\bwater_condenser\b/gi, "water condenser"],
  [/\bbattery_bank\b/gi, "battery bank"],
  [/\bstorage_depot\b/gi, "supply depot"],
  [/\bradio_relay\b/gi, "radio relay"],
  [/\bsensor_mast\b/gi, "sensor mast"],
  [/\bgeothermal_tap\b/gi, "geothermal tap"],
  [/\bseed_bed\b/gi, "seed bed"],
  [/\bbio_vault\b/gi, "Bio-Vault"],
  [/\bbio_samples\b/gi, "bio samples"],
  [/\burban_ruin\b/gi, "urban ruin"],
  [/\bscrap_steel\b/gi, "steel"],
  [/\bsilicon_waste\b/gi, "silicon"],
  [/\bprecision_parts\b|\bpp\b/gi, "precision parts"],
  [/\bbatt\s*(\d+(?:\.\d+)?)%/gi, "$1% battery"],
  [/\bsteel\s*(\d+)\b/gi, "$1 kg steel"],
  [/\bFe:?(\d+)\b/g, "$1 kg steel"],
  [/\bCu:?(\d+)\b/g, "$1 kg copper"],
  [/\bSi:?(\d+)\b/g, "$1 kg silicon"],
  [/\bagg:?(\d+)\b/gi, "$1 kg aggregate"],
  [/\bH2O:?(\d+)\b/gi, "$1 L water"],
  [/(?<=[a-z])_(?=[a-z])/g, " "],
];

/** An H3 index, whole or cut short, with whatever marks it as one. */
const CELL_ID = /@?\b(?:h3:)?8[0-9a-f]{6,14}\b|@[0-9a-f]{5,10}\b/gi;

export function humanizeAgentText(raw: string): string {
  let out = raw
    .replace(/^[A-Z]+-\d+\s*(?:->\s*[A-Z0-9,\s-]+)?\s*(?:@?(?:h3:)?[0-9a-f]{7,15})?\s*:\s*/i, "")
    .replace(/\b(?:cell|hex)\s+(?=@?(?:h3:)?8[0-9a-f]{6,14}\b)/gi, "")
    .replace(CELL_ID, (id) => (/[a-f]/i.test(id) ? "a site nearby" : id))
    .replace(/\bstr_\d+\s*/gi, "")
    .replace(/\s*->\s*/g, " → ")
    .replace(/\(\s*\)/g, "");
  for (const [re, replacement] of HUMAN_TERM_RULES) out = out.replace(re, replacement);
  return out.replace(/\s{2,}/g, " ").trim();
}
