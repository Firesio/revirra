/** Pictures of robots, buildings and ruins. Each one is fetched the first time it is drawn. */

import type { LoadoutId, PoiKind, StructureTemplate } from "./types.js";

export type SpriteKey =
  | "unit-surveyor" | "unit-extractor" | "unit-hauler" | "unit-builder" | "unit-wreck" | "flora-canopy"
  | `struct-${Exclude<StructureTemplate, "landing_pad">}`
  | "poi-bio_vault" | "poi-urban_ruin" | "poi-refinery_slag" | "poi-fordable_ruin" | "poi-clean_spring" | "poi-tech_ruin";

const IMAGES = new Map<SpriteKey, object>();

export function spriteUrl(key: SpriteKey): string {
  return `/sprites/${key}.webp`;
}

/** `null` until the picture is here; callers draw a plain shape meanwhile. */
export function getSprite(key: SpriteKey): object | null {
  let image = IMAGES.get(key);
  if (!image) {
    const make: unknown = Reflect.get(globalThis, "Image");
    if (typeof make !== "function") return null;
    const made: unknown = Reflect.construct(make, []);
    if (typeof made !== "object" || made === null) return null;
    Reflect.set(made, "src", spriteUrl(key));
    IMAGES.set(key, made);
    image = made;
  }
  return Reflect.get(image, "complete") === true && Reflect.get(image, "naturalWidth") !== 0 ? image : null;
}

const UNIT_SPRITE: Readonly<Record<LoadoutId, SpriteKey>> = {
  SURVEYOR: "unit-surveyor", EXTRACTOR: "unit-extractor", HAULER: "unit-hauler", BUILDER: "unit-builder",
};

const POI_SPRITE: Readonly<Partial<Record<PoiKind, SpriteKey>>> = {
  bio_vault: "poi-bio_vault", urban_ruin: "poi-urban_ruin", refinery_slag: "poi-refinery_slag",
  fordable_ruin: "poi-fordable_ruin", clean_spring: "poi-clean_spring", tech_ruin: "poi-tech_ruin",
};

export function unitSpriteKey(loadout: LoadoutId): SpriteKey {
  return UNIT_SPRITE[loadout];
}

/** The landing pad is a flat marking on the ground, drawn by hand. */
export function structureSpriteKey(template: StructureTemplate): SpriteKey | null {
  return template === "landing_pad" ? null : `struct-${template}`;
}

export function poiSpriteKey(kind: PoiKind): SpriteKey | null {
  return POI_SPRITE[kind] ?? null;
}
