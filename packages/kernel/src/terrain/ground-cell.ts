/**
 * Untouched ground. What lies in a cell follows from the real place and the world seed alone,
 * so a cell nobody has changed never has to be stored: it can always be built again.
 */

import { haversineKm } from "../helpers/hex-math";
import { addMaterial, clamp } from "../helpers/state-utils";
import { nextFloat } from "../prng";
import { BASE_MATERIALS, SEEDS } from "../types/index";
import type { HexCell, HexPoi, MaterialRecord, RecordedPlace } from "../types/index";
import type { GroundSample } from "./terrain-tile";

export interface GroundSite {
  readonly h3Index: string;
  readonly lat: number;
  readonly lon: number;
  readonly neighbors: readonly string[];
  readonly regionH3: string;
}

/** A fixed sequence of numbers in 0..1 that belongs to this cell in this world. */
function cellDice(seed: number, h3Index: string): () => number {
  let state = 0x811c9dc5 ^ (seed >>> 0);
  for (let i = 0; i < h3Index.length; i += 1) {
    state = Math.imul(state ^ h3Index.charCodeAt(i), 0x01000193) >>> 0;
  }
  return () => {
    const roll = nextFloat(state);
    state = roll.nextState;
    return roll.value;
  };
}

/** What the ground looks like. The map calls it too, for ground nobody has charted yet. */
export function classifyBiome(ground: GroundSample, site: Pick<GroundSite, "lat">, poi: HexPoi | null): string {
  if (!ground.isLand) return "acid_sea";
  if (ground.isLake) return "acid_lake";
  if (ground.isRiver) return "acid_river_channel";
  if (poi?.type === "refinery_slag") return "petrochemical_slag";
  if (poi?.type === "alkaline_ridge") return "alkaline_serpentine_ridge";
  if (poi?.type === "geothermal_vent") return "geothermal_badlands";
  if (ground.urbanShare >= 0.5) return "urban_slag";
  if (site.lat < -62 || ground.elevationM > 4200) return "receding_ice_field";
  if (site.lat > 62) return "thawed_permafrost_flat";
  if (ground.aridity >= 0.72) return "ashen_desert";
  if (ground.elevationM >= 900) return "scoured_ridge_hardpan";
  return ground.aridity <= 0.28 ? "dead_forest_mire" : "sulfate_hardpan";
}

type PoiChance = readonly [HexPoi["type"], number];

function poiChances(ground: GroundSample): readonly PoiChance[] {
  const { urbanShare: urban, aridity, geothermal } = ground;
  return [
    ["bio_vault", 0.0035],
    ["geothermal_vent", geothermal > 0.55 ? 0.05 : 0],
    ["tech_ruin", urban * 0.07],
    ["refinery_slag", urban * 0.05],
    ["urban_ruin", urban * 0.2],
    ["black_box", 0.013 + urban * 0.012],
    ["clean_spring", aridity < 0.6 ? 0.012 : 0.002],
    ["alkaline_ridge", ground.elevationM > 150 ? 0.016 : 0.004],
  ];
}

function furnishPoi(type: HexPoi["type"], h3Index: string, dice: () => number): HexPoi {
  const parts = (max: number) => ({ precisionPartsCache: 1 + Math.floor(dice() * max) });
  switch (type) {
    case "bio_vault":
      return { type, intactCryoCore: true, bioSamplesRemaining: 3 + Math.floor(dice() * 4), seedKind: SEEDS[Math.floor(dice() * SEEDS.length)] ?? "seed_moss", ...parts(2) };
    case "black_box":
      return { type, blackBoxId: `rec-${h3Index.slice(3, 9)}`, blackBoxSummary: "Pre-exodus flight recorder, partly legible", ...parts(1) };
    case "tech_ruin":
      return { type, ...parts(3) };
    case "urban_ruin":
      return dice() < 0.35 ? { type, ...parts(1) } : { type };
    default:
      return { type };
  }
}

function placePoi(ground: GroundSample, h3Index: string, dice: () => number): HexPoi | null {
  let ticket = dice();
  for (const [type, chance] of poiChances(ground)) {
    ticket -= chance;
    if (ticket < 0) return furnishPoi(type, h3Index, dice);
  }
  return null;
}

/** What each landmark adds to the ground around it, in kilograms (vault samples are counted on the site). */
const POI_DEPOSITS: Readonly<Partial<Record<HexPoi["type"], MaterialRecord>>> = {
  urban_ruin: { scrap_steel: 420, copper: 60, silicon_waste: 40, spent_electrolyte: 40 },
  tech_ruin: { silicon_waste: 260, copper: 110, scrap_steel: 160, spent_electrolyte: 120 },
  refinery_slag: { carbon_slag: 900, scrap_steel: 240 },
  clean_spring: { fresh_water: 900 },
  alkaline_ridge: { neutralizer_chem: 420, aggregate: 300 },
  geothermal_vent: { neutralizer_chem: 60, aggregate: 200 },
};

/** What cities left behind. Each district made and stored its own kind, so one is plentiful there and the rest is traces. */
const SALVAGE = ["scrap_steel", "copper", "silicon_waste"] as const;
const PLENTY = 1.5;
/** Steel is in every wall and every bridge: a first few structures can be raised anywhere. */
const TRACES = { scrap_steel: 0.12, copper: 0.03, silicon_waste: 0.03 } as const;
/** A district is one H3 resolution 5 parent, about 17 km across: the digits below it are cut off. */
const DISTRICT_RES = 5;
const DISTRICT_SHIFT = BigInt(45 - 3 * DISTRICT_RES);
const BASE_CELL_SHIFT = 45n;

export function districtOf(h3Index: string): string {
  return (BigInt(`0x${h3Index}`) >> DISTRICT_SHIFT).toString(16);
}

function districtSalvage(seed: number, h3Index: string): (typeof SALVAGE)[number] | undefined {
  // On a honeycomb three kinds are enough for no two neighbours to share one. Each digit of an H3 index is a
  // step on that comb, and the number of its bits is how many kinds further the step leads.
  const index = BigInt(`0x${h3Index}`);
  let kind = Number((index >> BASE_CELL_SHIFT) & 127n) + Math.floor(cellDice(seed, "districts")() * SALVAGE.length);
  for (let res = 1; res <= DISTRICT_RES; res += 1) {
    const step = Number((index >> BigInt(45 - 3 * res)) & 7n);
    kind += (step & 1) + ((step >> 1) & 1) + (step >> 2);
  }
  return SALVAGE[kind % SALVAGE.length];
}

function layDeposits(ground: GroundSample, poi: HexPoi | null, plenty: string | undefined, dice: () => number): MaterialRecord {
  const urban = ground.urbanShare;
  const kg = (base: number, spread: number) => Math.round(base + spread * dice());
  const base: MaterialRecord = {
    aggregate: kg(140, 300) + Math.round(Math.max(0, ground.elevationM) * 0.1),
    scrap_steel: Math.round(urban * kg(420, 280)) + (dice() < 0.25 ? kg(20, 70) : 0),
    copper: Math.round(urban * kg(40, 50)),
    silicon_waste: Math.round(urban * kg(30, 50)) + (dice() < 0.12 ? kg(10, 30) : 0),
    fresh_water: Math.round((1 - ground.aridity) * kg(20, 60)),
  };
  const extra = poi ? (POI_DEPOSITS[poi.type] ?? {}) : {};
  for (const material of BASE_MATERIALS) {
    addMaterial(base, material, Math.round((extra[material] ?? 0) * (0.7 + 0.6 * dice())));
  }
  addMaterial(base, "spent_electrolyte", extra.spent_electrolyte ?? 0);
  for (const material of SALVAGE) {
    base[material] = Math.round((base[material] ?? 0) * (material === plenty ? PLENTY : TRACES[material]));
  }
  return Object.fromEntries(Object.entries(base).filter(([, qty]) => qty > 0));
}

/** What turns a turbine where nothing lifts it out of the drag of the ground; the open plains of the high latitudes have more. */
const WIND_ON_THE_FLAT = 0.19;
const WIND_BY_LATITUDE = 0.08;
/** The force of the wind grows with its cube, so a crest gives several times what the land around it does. */
const WIND_ON_A_CREST = 0.56;
const CREST_M = 45;
/** A hollow lies in the lee of everything. */
const LEE = 0.05;

function windOn({ lat }: GroundSite, reliefM: number): number {
  const lift = reliefM < 0 ? -LEE * Math.min(1, -reliefM / CREST_M) : WIND_ON_A_CREST * Math.min(1, reliefM / CREST_M) ** 1.5;
  return WIND_ON_THE_FLAT + WIND_BY_LATITUDE * Math.min(1, Math.abs(lat) / 55) + lift;
}

function climateIndices(ground: GroundSample, site: GroundSite, reliefM: number, dice: () => number) {
  return {
    sunlightIndex: Number(clamp(0.58 + 0.27 * ground.aridity + 0.06 * dice(), 0.4, 0.95).toFixed(3)),
    windIndex: Number(clamp(windOn(site, reliefM) + 0.08 * dice(), 0.05, 0.95).toFixed(3)),
    geothermalIndex: Number(clamp(ground.geothermal * (0.35 + 0.65 * dice()), 0.01, 0.98).toFixed(3)),
    waterAvailability: Number(clamp(0.6 * (1 - ground.aridity) + 0.05 * dice(), 0, 0.7).toFixed(3)),
  };
}

/** Wet cold ground kept more of its life than deserts and city slag; carbonate rock buffers the acid. */
function soilCondition(ground: GroundSample, poi: HexPoi | null, dice: () => number): number {
  const spread = dice();
  if (poi?.type === "alkaline_ridge") return Number((0.38 + 0.08 * spread).toFixed(3));
  const wet = 0.16 * (1 - ground.aridity);
  const height = Math.min(0.08, Math.max(0, ground.elevationM) / 30_000);
  return Number(clamp(0.05 + wet + height - 0.07 * ground.urbanShare + 0.08 * spread, 0.03, 0.34).toFixed(3));
}

export function buildGroundCell(seed: number, site: GroundSite, ground: GroundSample, reliefM: number): HexCell {
  const dice = cellDice(seed, site.h3Index);
  const openWater = !ground.isLand || ground.isLake;
  const isWater = openWater || ground.isRiver;
  // Collapsed bridges and harbour works leave a way across inside former cities; rivers can be waded.
  const fordableRuin = isWater && (ground.isRiver || ground.urbanShare >= 0.3);
  const poi = isWater ? null : placePoi(ground, site.h3Index, dice);
  const climate = climateIndices(ground, site, reliefM, dice);
  const ambientAir = Number(clamp(0.6 - 0.16 * ground.urbanShare - 0.05 * dice(), 0.35, 0.62).toFixed(3));
  const biome = classifyBiome(ground, site, poi);
  return {
    ...site,
    elevationM: openWater && !ground.isLake ? Math.min(-1, ground.elevationM) : ground.elevationM,
    reliefM,
    biome,
    isWater,
    fordableRuin,
    ambientAir,
    ...climate,
    ...(poi?.type === "geothermal_vent" ? { geothermalIndex: Math.max(0.7, climate.geothermalIndex) } : {}),
    urbanRuinDensity: Number(ground.urbanShare.toFixed(3)),
    poi,
    resources: isWater ? {} : layDeposits(ground, poi, districtSalvage(seed, site.h3Index), dice),
    groundItems: {},
    revivalMetrics: { soilHealth: isWater ? 0 : soilCondition(ground, poi, dice), biomass: 0, airPurity: ambientAir },
    tailingsLoad: 0,
    busBufferKwh: 0,
    occupiedByUnitId: null,
    isGreenHex: false,
  };
}

/** Closer than this the finder would have come upon it anyway. */
const NEAREST_WAYPOINT_KM = 9;
const WAYPOINTS: readonly HexPoi["type"][] = ["bio_vault", "alkaline_ridge", "black_box", "tech_ruin"];

/** The last waypoint in a recorder: the nearest vault out there, else the next best place somebody flew to. */
export function pickRecordedPlace(from: HexCell, around: readonly HexCell[]): RecordedPlace | null {
  const km = (c: HexCell): number => haversineKm(from.lat, from.lon, c.lat, c.lon);
  const far = around.filter((c) => km(c) >= NEAREST_WAYPOINT_KM).sort((a, b) => km(a) - km(b));
  for (const kind of WAYPOINTS) {
    const place = far.find((c) => c.poi?.type === kind);
    if (place) return { h3Index: place.h3Index, lat: place.lat, lon: place.lon, kind };
  }
  return null;
}
