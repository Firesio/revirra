/**
 * One icon set for the whole viewer. Each icon lives on a 24×24 grid as straight `M/L/Z`
 * strokes plus circles, so the map canvas and the HUD (`components/Icon.tsx`) draw the same shape.
 */

import type { Canvas2DSink } from "./canvas-port.js";
import type { PoiKind, StructureView } from "./types.js";

type Circle = readonly [cx: number, cy: number, r: number];

export interface IconShape {
  readonly stroke?: string;
  readonly solid?: string;
  readonly rings?: readonly Circle[];
  readonly dots?: readonly Circle[];
}

export const ICONS = {
  alert: { stroke: "M12 4L12 14", dots: [[12, 19, 1.6]] },
  anchor: { stroke: "M12 7L12 21M7 11L17 11M4 14L5 18L12 21L19 18L20 14", rings: [[12, 4.8, 2.2]] },
  antenna: { stroke: "M12 21L12 10M8 21L16 21M5 3.5L3.5 8L5 12.5M19 3.5L20.5 8L19 12.5M8.6 5.5L7.8 8L8.6 10.5M15.4 5.5L16.2 8L15.4 10.5", dots: [[12, 8, 1.8]] },
  arrow: { stroke: "M4 12L19 12M13 6L19 12L13 18" },
  battery: { stroke: "M3 8L18 8L18 17L3 17ZM21 11L21 14M7 11L7 14M11 11L11 14" },
  bolt: { solid: "M13 2L5 14L11 14L10 22L19 9L13 9Z" },
  box: { stroke: "M4 8L12 4L20 8L20 17L12 21L4 17ZM4 8L12 12L20 8M12 12L12 21" },
  bridge: { stroke: "M2 16L22 16M5 16L5 21M19 16L19 21M2 13L7 6L12 11L17 6L22 13" },
  camera: { stroke: "M3 7L15 7L15 18L3 18ZM15 11.5L21.5 8L21.5 17L15 13.5" },
  check: { stroke: "M4 13L10 19L20 6" },
  chip: { stroke: "M6 6L18 6L18 18L6 18ZM10 10L14 10L14 14L10 14ZM9 2.5L9 6M15 2.5L15 6M9 18L9 21.5M15 18L15 21.5M2.5 9L6 9M2.5 15L6 15M18 9L21.5 9M18 15L21.5 15" },
  close: { stroke: "M5 5L19 19M19 5L5 19" },
  crater: { stroke: "M2 17L7 11L10 13L14 13L17 11L22 17ZM12 3L12 9M7 4.5L9 9M17 4.5L15 9" },
  dots: { dots: [[5, 12, 2.1], [12, 12, 2.1], [19, 12, 2.1]] },
  drop: { stroke: "M12 3L18 12L18 16L15 20L9 20L6 16L6 12Z" },
  earth: { stroke: "M3 12L21 12M12 3L8 8L8 16L12 21M12 3L16 8L16 16L12 21", rings: [[12, 12, 9]] },
  factory: { stroke: "M3 21L3 10L9 14L9 10L15 14L15 4L20 4L21 21Z" },
  flame: { stroke: "M12 3L17 10L19 15L16 20L8 20L5 15L8 11L10 13Z" },
  flask: { stroke: "M8.5 3L15.5 3M10 3L10 9L5 19L7 21L17 21L19 19L14 9L14 3M8 14L16 14" },
  hammer: { stroke: "M4 20L13 11M10.5 8L15 3.5L20.5 9L16 13.5Z" },
  hex: { stroke: "M12 3L20 7.5L20 16.5L12 21L4 16.5L4 7.5Z" },
  leaf: { stroke: "M5 19L5 12L8 7L13 4.5L20 4L19.5 11L17 16L12 19ZM4 21L14 10" },
  log: { stroke: "M6 3L18 3L18 21L6 21ZM9 8L15 8M9 12L15 12M9 16L13 16" },
  map: { stroke: "M3 6L9 4L15 6L21 4L21 18L15 20L9 18L3 20ZM9 4L9 18M15 6L15 20" },
  minus: { stroke: "M5 12L19 12" },
  pick: { stroke: "M4 21L14 10M5 8L10 4.5L16 5L19.5 8.5L20 14" },
  ping: { rings: [[12, 12, 9.2], [12, 12, 4.8]], dots: [[12, 12, 1.7]] },
  plus: { stroke: "M5 12L19 12M12 5L12 19" },
  question: { stroke: "M8 8L9.5 5L14.5 5L16 8L15 11L12 13L12 16", dots: [[12, 20, 1.5]] },
  radio: { stroke: "M4 5L20 5L20 16L11 16L7 20.5L7 16L4 16ZM8 9L16 9M8 12L13 12" },
  ruin: { stroke: "M4 21L4 9L8 5L8 10L13 4L13 12L17 9L20 12L20 21ZM9 21L9 16L14 16L14 21" },
  search: { stroke: "M14.5 14.5L21 21", rings: [[10, 10, 6]] },
  settings: { stroke: "M4 6L7 6M11.4 6L20 6M4 12L12.6 12M17 12L20 12M4 18L6 18M10.4 18L20 18", rings: [[9.2, 6, 2.2], [14.8, 12, 2.2], [8.2, 18, 2.2]] },
  share: { stroke: "M12 15L12 3M7 8L12 3L17 8M5 13L5 21L19 21L19 13" },
  shield: { stroke: "M12 3L20 6L19 14L12 21L5 14L4 6Z" },
  signal: { stroke: "M4 20L4 16M9.3 20L9.3 12M14.6 20L14.6 8M20 20L20 4" },
  snow: { stroke: "M12 3L12 21M4.2 7.5L19.8 16.5M19.8 7.5L4.2 16.5M9.5 4.5L12 7L14.5 4.5M9.5 19.5L12 17L14.5 19.5" },
  sprout: { stroke: "M12 21L12 11M12 14L6 12L4 6L10 8L12 12M12 11L14 6L20 4L18 10L12 12" },
  steam: { stroke: "M6 20L4.5 16L7.5 12L4.5 8L6 4M12 20L10.5 16L13.5 12L10.5 8L12 4M18 20L16.5 16L19.5 12L16.5 8L18 4" },
  sun: { stroke: "M12 2L12 5.5M12 18.5L12 22M2 12L5.5 12M18.5 12L22 12M5 5L7.4 7.4M16.6 16.6L19 19M5 19L7.4 16.6M16.6 7.4L19 5", rings: [[12, 12, 3.8]] },
  target: { stroke: "M12 2L12 7M12 17L12 22M2 12L7 12M17 12L22 12", rings: [[12, 12, 6]] },
  thought: { rings: [[13, 9, 6.6]], dots: [[6.5, 17.5, 2], [3.5, 21, 1.3]] },
  wind: { stroke: "M3 8L14 8L17 5M3 12L21 12M3 16L13 16L16 19" },
} as const satisfies Readonly<Record<string, IconShape>>;

export type IconName = keyof typeof ICONS;

const STRUCTURE_ICON: Readonly<Record<StructureView["template"], IconName>> = {
  solar_pad: "sun",
  storage_depot: "box",
  shelter_repair_bay: "shield",
  wind_turbine: "wind",
  battery_bank: "battery",
  seed_bed: "sprout",
  soil_neutralizer: "flask",
  water_condenser: "drop",
  radio_relay: "antenna",
  geothermal_tap: "steam",
  sensor_mast: "signal",
  slag_burner: "flame",
  landing_pad: "target",
};

const POI_ICON: Readonly<Record<PoiKind, IconName>> = {
  bio_vault: "snow",
  geothermal_vent: "steam",
  clean_spring: "drop",
  tech_ruin: "chip",
  urban_ruin: "ruin",
  refinery_slag: "factory",
  fordable_ruin: "bridge",
  black_box: "alert",
  alkaline_ridge: "hex",
  debris_crater: "crater",
};

export function structureIcon(template: StructureView["template"]): IconName {
  return STRUCTURE_ICON[template];
}

export function poiIcon(kind: PoiKind): IconName {
  return POI_ICON[kind];
}

type PathStep = readonly [op: string, x: number, y: number];

const PARSED = new Map<string, readonly PathStep[]>();

function parsePath(path: string): readonly PathStep[] {
  const cached = PARSED.get(path);
  if (cached) return cached;
  const steps: PathStep[] = [];
  for (const m of path.matchAll(/([ML])([\d.]+) ([\d.]+)|Z/g)) steps.push([m[1] ?? "Z", Number(m[2] ?? 0), Number(m[3] ?? 0)]);
  PARSED.set(path, steps);
  return steps;
}

function tracePath(ctx: Canvas2DSink, path: string, x0: number, y0: number, k: number): void {
  ctx.beginPath();
  for (const [op, x, y] of parsePath(path)) {
    if (op === "Z") ctx.closePath();
    else if (op === "M") ctx.moveTo(x0 + x * k, y0 + y * k);
    else ctx.lineTo(x0 + x * k, y0 + y * k);
  }
}

/** Draws an icon centred on `(cx, cy)`, `size` pixels across. */
export function drawIcon(ctx: Canvas2DSink, name: IconName, cx: number, cy: number, size: number, color: string): void {
  const shape: IconShape = ICONS[name];
  const k = size / 24;
  const x0 = cx - size / 2; const y0 = cy - size / 2;
  ctx.setStroke(color, Math.max(1.2, 2.2 * k));
  if (shape.stroke) { tracePath(ctx, shape.stroke, x0, y0, k); ctx.stroke(); }
  for (const [x, y, r] of shape.rings ?? []) { ctx.beginPath(); ctx.arc(x0 + x * k, y0 + y * k, r * k, 0, Math.PI * 2); ctx.stroke(); }
  ctx.setFill(color);
  if (shape.solid) { tracePath(ctx, shape.solid, x0, y0, k); ctx.fill(); }
  for (const [x, y, r] of shape.dots ?? []) { ctx.beginPath(); ctx.arc(x0 + x * k, y0 + y * k, r * k, 0, Math.PI * 2); ctx.fill(); }
}
