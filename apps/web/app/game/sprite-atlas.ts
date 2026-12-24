/** Pictures of robots, buildings, ruins, materials, and animated sprite sheets. Each one is fetched the first time it is drawn. */

import type { Canvas2DSink } from "./canvas-port.js";
import type { LoadoutId, PoiKind, StructureTemplate } from "./types.js";

export type SpriteKey =
  | "unit-surveyor" | "unit-extractor" | "unit-hauler" | "unit-builder" | "unit-wreck" | "flora-canopy"
  | `struct-${Exclude<StructureTemplate, "landing_pad">}`
  | "poi-bio_vault" | "poi-urban_ruin" | "poi-refinery_slag" | "poi-fordable_ruin" | "poi-clean_spring" | "poi-tech_ruin";

/** These have one picture and no moving sheet. */
const STILL_STRUCTURES = ["power_line", "auto_digger", "parts_workshop", "filter_tower", "pod_shell"] as const;
type StillStructure = (typeof STILL_STRUCTURES)[number];

type UnitAnimState = "idle" | "move" | "work";
export type AnimKey =
  | `unit-${"surveyor" | "extractor" | "hauler" | "builder"}-${UnitAnimState}`
  | `struct-${Exclude<StructureTemplate, "landing_pad" | StillStructure>}-active`;

export interface AnimSheet {
  readonly image: object;
  readonly cols: number;
  readonly frames: number;
  readonly cellSize: number;
  readonly fps: number;
}

const IMAGES = new Map<string, object>();

export function spriteUrl(key: SpriteKey): string {
  return `/sprites/${key}.webp`;
}

function animSheetUrl(key: AnimKey): string {
  return `/sprites/anim/${key}.webp`;
}

export function materialSpriteUrl(mat: string): string {
  return `/sprites/mat-${mat.startsWith("seed_") ? "bio_sample" : mat}.webp`;
}

function loadImage(url: string): object | null {
  let image = IMAGES.get(url);
  if (!image) {
    const make: unknown = Reflect.get(globalThis, "Image");
    if (typeof make !== "function") return null;
    const made: unknown = Reflect.construct(make, []);
    if (typeof made !== "object" || made === null) return null;
    Reflect.set(made, "src", url);
    IMAGES.set(url, made);
    image = made;
  }
  return Reflect.get(image, "complete") === true && Reflect.get(image, "naturalWidth") !== 0 ? image : null;
}

export function getMaterialSprite(mat: string): object | null {
  return loadImage(materialSpriteUrl(mat));
}

/** `null` until the picture is here; callers draw a plain shape meanwhile. */
export function getSprite(key: SpriteKey): object | null {
  return loadImage(spriteUrl(key));
}

export function getAnimSheet(key: AnimKey): AnimSheet | null {
  const image = loadImage(animSheetUrl(key));
  if (!image) return null;
  return { image, ...animSheetLayout(key) };
}

/** How the frames of a sheet are laid out; `manifest.json` beside the sheets says the same. */
export function animSheetLayout(key: string): Omit<AnimSheet, "image"> {
  const isUnit = key.startsWith("unit-");
  const fps = isUnit && key.endsWith("-move") ? 12 : 10;
  const cellSize = isUnit ? 224 : key === "struct-seed_bed-active" ? 272 : 256;
  return { cols: 8, frames: 30, cellSize, fps };
}

/** Draws the current frame of an animated sheet when ready, else falls back cleanly to the static image. */
export function drawSpriteFrame(
  ctx: Canvas2DSink, sheet: AnimSheet | null, fallback: object | null,
  dx: number, dy: number, dw: number, dh: number, timeMs: number, still: boolean, speed: number,
): boolean {
  if (sheet && !still) {
    const idx = Math.floor((timeMs / 1000) * sheet.fps * speed) % sheet.frames;
    const col = idx % sheet.cols;
    const row = Math.floor(idx / sheet.cols);
    const cs = sheet.cellSize;
    ctx.drawCanvasImageRect(sheet.image, col * cs, row * cs, cs, cs, dx, dy, dw, dh);
    return true;
  }
  if (fallback) {
    ctx.drawCanvasImage(fallback, dx, dy, dw, dh);
    return true;
  }
  return false;
}

const UNIT_SPRITE: Readonly<Record<LoadoutId, SpriteKey>> = {
  SURVEYOR: "unit-surveyor", EXTRACTOR: "unit-extractor", HAULER: "unit-hauler", BUILDER: "unit-builder",
};

const UNIT_PREFIX: Readonly<Record<LoadoutId, "surveyor" | "extractor" | "hauler" | "builder">> = {
  SURVEYOR: "surveyor", EXTRACTOR: "extractor", HAULER: "hauler", BUILDER: "builder",
};

/** Where the middle of the feet lies in the picture, as a share of its height: that point stands on the ground. */
const UNIT_FOOTING: Readonly<Record<LoadoutId, number>> = { SURVEYOR: 0.86, EXTRACTOR: 0.74, HAULER: 0.74, BUILDER: 0.77 };

/** How much of the picture is empty above the head. */
const UNIT_HEADROOM: Readonly<Record<LoadoutId, number>> = { SURVEYOR: 0.05, EXTRACTOR: 0.2, HAULER: 0.2, BUILDER: 0.17 };

/** Height of the head over the feet, as a share of the picture. */
export function unitHeight(loadout: LoadoutId): number {
  return UNIT_FOOTING[loadout] - UNIT_HEADROOM[loadout];
}

export function unitFooting(loadout: LoadoutId): number {
  return UNIT_FOOTING[loadout];
}

const POI_SPRITE: Readonly<Partial<Record<PoiKind, SpriteKey>>> = {
  bio_vault: "poi-bio_vault", urban_ruin: "poi-urban_ruin", refinery_slag: "poi-refinery_slag",
  fordable_ruin: "poi-fordable_ruin", clean_spring: "poi-clean_spring", tech_ruin: "poi-tech_ruin",
};

export function unitSpriteKey(loadout: LoadoutId): SpriteKey {
  return UNIT_SPRITE[loadout];
}

export function unitAnimKey(loadout: LoadoutId, tool: string): AnimKey {
  const state: UnitAnimState = tool === "navigate" ? "move" : tool === "idle" || tool === "standby" ? "idle" : "work";
  return `unit-${UNIT_PREFIX[loadout]}-${state}`;
}

/** The landing pad is a flat marking on the ground, drawn by hand. */
export function structureSpriteKey(template: StructureTemplate): SpriteKey | null {
  return template === "landing_pad" ? null : `struct-${template}`;
}

function isStill(template: StructureTemplate): template is StillStructure {
  return STILL_STRUCTURES.some((s) => s === template);
}

export function structureAnimKey(template: StructureTemplate): AnimKey | null {
  return template === "landing_pad" || isStill(template) ? null : `struct-${template}-active`;
}

export function poiSpriteKey(kind: PoiKind): SpriteKey | null {
  return POI_SPRITE[kind] ?? null;
}
