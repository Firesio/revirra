/** Words for what the server sends as ids. Raw ids never reach the screen. */

import type { AuxRetrofitId, FrontView, GroundView, HomeListenerView, LoadoutId, PoiKind, StructureTemplate, UnitView } from "./types.js";

type HomeOrderStatus = NonNullable<HomeListenerView["status"]>;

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
  power_line: "Power Line",
  auto_digger: "Automatic Digger",
  parts_workshop: "Parts Workshop",
  filter_tower: "Filter Tower",
  pod_shell: "Pod Shell",
};

const MATERIAL_LABEL: Readonly<Record<string, string>> = {
  scrap_steel: "Scrap Steel",
  copper: "Copper",
  silicon_waste: "Silicon Scrap",
  aggregate: "Aggregate",
  carbon_slag: "Carbon Slag",
  precision_parts: "Precision Parts",
  neutralizer_chem: "Neutralizer",
  acid_residue: "Acid Residue",
  charged_electrolyte: "Charged Electrolyte",
  spent_electrolyte: "Spent Electrolyte",
  fresh_water: "Fresh Water",
  seed_moss: "Moss Seed",
  seed_reed: "Reed Seed",
  seed_grass: "Grass Seed",
  seed_shrub: "Shrub Seed",
};

const ORDER_LABEL: Readonly<Record<HomeOrderStatus, string>> = {
  ON_ITS_WAY: "On its way down", PENDING: "Waiting for an answer", ACCEPT: "Accepted", DEFER: "Put off", MODIFY: "Accepted with changes", DECLINE: "Refused",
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

/** What became of an order. */
export function formatOrder(status: HomeOrderStatus): string {
  return ORDER_LABEL[status];
}

export function formatWeather(weather: FrontView["kind"]): string {
  if (weather === "orbital_debris_reentry") return "Falling Debris";
  if (weather === "subsurface_collapse") return "Ground Collapse";
  if (weather === "acid_fog") return "Acid Fog";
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

export function lowerFirst(text: string): string {
  return `${text.slice(0, 1).toLowerCase()}${text.slice(1)}`;
}

/** What viewers call a node: the name its robots share, such as `MERIDIAN` for `MERIDIAN-S` and `MERIDIAN-B`. */
export function nodeName(nodeId: string, units: readonly UnitView[]): string {
  const [first, ...others] = units.filter((u) => u.nodeId === nodeId).map((u) => u.callsign);
  if (first === undefined) return "A node no longer here";
  let shared = first;
  for (const name of others) while (!name.startsWith(shared)) shared = shared.slice(0, -1);
  const trimmed = shared.replace(/[-_ ]+\S?$/, "");
  return trimmed.length >= 3 ? trimmed : others.length > 0 ? `${first} and ${String(others.length)} more` : first;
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
  [/\bacid_fog\b/gi, "acid fog"],
  [/\bpower_line\b/gi, "power line"],
  [/\bauto_digger\b/gi, "automatic digger"],
  [/\bparts_workshop\b/gi, "parts workshop"],
  [/\bfilter_tower\b/gi, "filter tower"],
  [/\bpod_shell\b/gi, "pod shell"],
  [/\bacid_residue\b/gi, "acid residue"],
  [/\b(charged|spent)_electrolyte\b/gi, "$1 electrolyte"],
  [/\blanding_pad\b/gi, "landing pad"],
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
  [/\bseed_(moss|reed|grass|shrub)\b/gi, "$1 seed"],
  [/\bblack_box\b/gi, "black box"],
  [/\balkaline_ridge\b/gi, "alkaline ridge"],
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
const CELL_ID = "@?\\b(?:h3:)?8(?=[0-9a-f]*[a-f])[0-9a-f]{6,14}\\b|@[0-9a-f]{5,10}\\b";
/** The last few signs of one, as robots shorten them among themselves: `42c`, `4594e`, `4a2/4a3`. */
const SHORT_ID = "\\b(?=[0-9a-f]*[0-9])(?=[0-9a-f]*[a-f])[0-9a-f]{3,5}\\b";
/** Only digits are left of some: `at 434`. A number that counts something is followed by what it counts. */
const COUNTS = "(?!\\s*(?:%|[-–]|to\\s+\\d|[a-zA-Z]{1,4}\\d|k?[gmWVA]\\b|k?Wh?\\b|km|min|hours?|h\\b|d\\b|s\\b|L\\b|[Uu]TC|pct|percent|units?|cells?|deg|°|x\\b)|[.:,]\\d)";
const DIGITS_ID = `\\b(?!\\d?\\d00\\b)\\d{3,5}\\b${COUNTS}`;
const NEXT = "(?:\\s*(?:,|/|&|\\+|and|or)\\s*)";
const CELLS = new RegExp(`(?:\\b(?:cells?|hex(?:es)?|site)\\s+)?(?:${CELL_ID}|${SHORT_ID})(?:${NEXT}(?:${CELL_ID}|${SHORT_ID}))*`, "gi");
const CELLS_IN_DIGITS = new RegExp(`(?<=\\b(?:at|on|cells?|near|towards?|reach|inside|(?:mov(?:e|ed|ing)|head(?:ed|ing)?|go(?:ing)?|driv(?:e|ing)|run|trip|come|back|return(?:ing)?)(?:\\s\\w+)?\\s(?:to|for|from))\\s)${DIGITS_ID}(?:${NEXT}${DIGITS_ID})*`, "gi");

/** After these a place is awaited; after a noun its number only repeats what was said: `the spring 877a6e4a6ffffff`. */
const AWAITS_PLACE = /(?:^|[.:;!?(]\s*|\b(?:at|on|in|to|from|near|into|onto|towards?|via|around|of|for|reach|is|inside|past|and|than|both|leave|scout|try|dig|survey|visit)\s+)$/i;

function placeWords(found: string, at: number, whole: string): string {
  const before = whole.slice(0, at);
  if (!AWAITS_PLACE.test(before)) return "";
  const words = /[,/&+]|\band\b|\bor\b/.test(found) ? "sites nearby" : "a site nearby";
  return /(?:^|[.!?]\s*)$/.test(before) ? `${words.slice(0, 1).toUpperCase()}${words.slice(1)}` : words;
}

/** Numbers of places mean nothing to a viewer, and no raw id reaches the screen. */
function withoutCells(text: string): string {
  return text.replace(CELLS, placeWords).replace(CELLS_IN_DIGITS, "a site nearby").replace(/\b(cells?|at|on) a site nearby/gi, (all, word: string) => (/^cell/i.test(word) ? "a site nearby" : all));
}

export function humanizeAgentText(raw: string): string {
  let out = withoutCells(raw.replace(/^[A-Z]+-\d+\s*(?:->\s*[A-Z0-9,\s-]+)?\s*(?:@?(?:h3:)?[0-9a-f]{7,15})?\s*:\s*/i, ""))
    .replace(/\bstr_\d+\s*/gi, "")
    .replace(/\s*->\s*/g, " → ")
    .replace(/\(\s*\)/g, "");
  for (const [re, replacement] of HUMAN_TERM_RULES) out = out.replace(re, replacement);
  return out.replace(/\s{2,}/g, " ").replace(/ (?=[,.;:!?)](?:\s|$))/g, "").trim();
}
