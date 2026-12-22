import type { LoadoutId, MapHexCell, StructureView } from "./types.js";

export type SpriteKey =
  | "earth-apocalypse"
  | "fx-fog-cloud"
  | "hex-hardpan"
  | "hex-slag"
  | "hex-urban"
  | "hex-ridge"
  | "hex-water"
  | "hex-revived"
  | "unit-surveyor"
  | "unit-extractor"
  | "unit-hauler"
  | "unit-builder"
  | "unit-wreck"
  | "struct-solar_pad"
  | "struct-wind_turbine"
  | "struct-battery_bank"
  | "struct-shelter_repair_bay"
  | "struct-storage_depot"
  | "struct-slag_burner"
  | "struct-soil_neutralizer"
  | "struct-water_condenser"
  | "struct-seed_bed"
  | "struct-radio_relay"
  | "struct-geothermal_tap"
  | "struct-sensor_mast"
  | "poi-bio_vault"
  | "poi-urban_ruin"
  | "poi-refinery_slag"
  | "poi-fordable_ruin"
  | "poi-clean_spring"
  | "poi-tech_ruin"
  | "flora-canopy";

export interface SpriteImageLike {
  readonly complete: boolean;
  readonly naturalWidth: number;
  src: string;
}

const ALL_SPRITE_KEYS: readonly SpriteKey[] = [
  "earth-apocalypse",
  "fx-fog-cloud",
  "hex-hardpan",
  "hex-slag",
  "hex-urban",
  "hex-ridge",
  "hex-water",
  "hex-revived",
  "unit-surveyor",
  "unit-extractor",
  "unit-hauler",
  "unit-builder",
  "unit-wreck",
  "struct-solar_pad",
  "struct-wind_turbine",
  "struct-battery_bank",
  "struct-shelter_repair_bay",
  "struct-storage_depot",
  "struct-slag_burner",
  "struct-soil_neutralizer",
  "struct-water_condenser",
  "struct-seed_bed",
  "struct-radio_relay",
  "struct-geothermal_tap",
  "struct-sensor_mast",
  "poi-bio_vault",
  "poi-urban_ruin",
  "poi-refinery_slag",
  "poi-fordable_ruin",
  "poi-clean_spring",
  "poi-tech_ruin",
  "flora-canopy",
] as const;

const CACHE = new Map<SpriteKey, SpriteImageLike>();

function createRawImage(src: string): { readonly handle: SpriteImageLike; readonly raw: object } | null {
  const ctor: unknown = Reflect.get(globalThis, "Image");
  if (typeof ctor !== "function") return null;
  const raw: unknown = Reflect.construct(ctor, []);
  if (typeof raw !== "object" || raw === null) return null;
  Reflect.set(raw, "src", src);
  const handle: SpriteImageLike = {
    get complete() { return Reflect.get(raw, "complete") === true; },
    get naturalWidth() {
      const nw: unknown = Reflect.get(raw, "naturalWidth");
      return typeof nw === "number" ? nw : 0;
    },
    get src() {
      const s: unknown = Reflect.get(raw, "src");
      return typeof s === "string" ? s : src;
    },
    set src(next: string) { Reflect.set(raw, "src", next); },
  };
  return { handle, raw };
}

const RAW_CACHE = new Map<SpriteKey, object>();

export function spriteUrl(key: SpriteKey): string {
  return `/sprites/${key}.webp`;
}

export function preloadAllSprites(): void {
  if (typeof Reflect.get(globalThis, "Image") !== "function") return;
  for (const key of ALL_SPRITE_KEYS) {
    if (CACHE.has(key)) continue;
    const entry = createRawImage(spriteUrl(key));
    if (!entry) return;
    CACHE.set(key, entry.handle);
    RAW_CACHE.set(key, entry.raw);
  }
}

export function getSprite(key: SpriteKey): object | null {
  const cached = CACHE.get(key);
  if (!cached) {
    const entry = createRawImage(spriteUrl(key));
    if (!entry) return null;
    CACHE.set(key, entry.handle);
    RAW_CACHE.set(key, entry.raw);
    return null;
  }
  if (!cached.complete || cached.naturalWidth <= 0) return null;
  return RAW_CACHE.get(key) ?? null;
}

export function unitSpriteKey(loadout: LoadoutId): SpriteKey {
  if (loadout === "SURVEYOR") return "unit-surveyor";
  if (loadout === "EXTRACTOR") return "unit-extractor";
  if (loadout === "HAULER") return "unit-hauler";
  return "unit-builder";
}

export function unitPortraitUrl(loadout: LoadoutId): string {
  return spriteUrl(unitSpriteKey(loadout));
}

export function structureSpriteKey(template: StructureView["template"]): SpriteKey {
  if (template === "solar_pad") return "struct-solar_pad";
  if (template === "wind_turbine") return "struct-wind_turbine";
  if (template === "battery_bank") return "struct-battery_bank";
  if (template === "shelter_repair_bay") return "struct-shelter_repair_bay";
  if (template === "storage_depot") return "struct-storage_depot";
  if (template === "slag_burner") return "struct-slag_burner";
  if (template === "soil_neutralizer") return "struct-soil_neutralizer";
  if (template === "water_condenser") return "struct-water_condenser";
  if (template === "seed_bed") return "struct-seed_bed";
  if (template === "radio_relay") return "struct-radio_relay";
  if (template === "geothermal_tap") return "struct-geothermal_tap";
  return "struct-sensor_mast";
}

export function biomeSpriteKey(cell: MapHexCell): SpriteKey {
  if (cell.isWater && !cell.fordableRuin) return "hex-water";
  if (cell.soilHealth >= 0.65 && cell.biomass >= 0.5 && cell.airPurity >= 0.55) return "hex-revived";
  if (cell.stripScar === true || cell.biome === "east_refinery_slag" || cell.biome === "petrochemical_slag") return "hex-slag";
  if (cell.fordableRuin || cell.biome === "coastal_urban_slag" || cell.biome === "south_cleanroom_ruin") return "hex-urban";
  if (cell.biome === "west_alkaline_ridge" || cell.biome === "alkaline_serpentine_ridge") return "hex-ridge";
  return "hex-hardpan";
}

export function poiSpriteKey(kind: string): SpriteKey | null {
  if (kind === "bio_vault") return "poi-bio_vault";
  if (kind === "urban_ruin") return "poi-urban_ruin";
  if (kind === "refinery_slag" || kind === "refinery_slag_yard") return "poi-refinery_slag";
  if (kind === "fordable_ruin") return "poi-fordable_ruin";
  if (kind === "clean_spring") return "poi-clean_spring";
  if (kind === "tech_ruin") return "poi-tech_ruin";
  return null;
}
