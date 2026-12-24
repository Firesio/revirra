/**
 * Every icon comes from Lucide (ISC licence, lucide.dev). The names here say what an icon means in
 * this viewer; the map canvas and the HUD (`components/Icon.tsx`) draw the same path.
 */

import {
  ArrowRight, BatteryMedium, Brain, Bridge, Building, CassetteTape, CircleDotDashed, CircleExclamationPoint, CircleQuestionMark, Cpu, Crosshair, Eye,
  Droplet, Ellipsis, Factory, Fan, Flag, Flame, FlaskConical, Globe, Hammer, Handshake, Hexagon, House, Leaf, LocateFixed, MessageSquareText, Minus, Mountain, Package, Pause, Pickaxe,
  PlaneLanding, Play, Plus, Satellite, RadioTower, Rocket, SatelliteDish, ScrollText, Search, Share, Shield, SlidersHorizontal, Snowflake, Sprout, Sun, Video, Volcano,
  Wind, X, Zap, ZapOff,
  type IconNode,
} from "lucide";
import type { Canvas2DSink } from "./canvas-port.js";
import type { PoiKind, StructureView } from "./types.js";

const ICONS = {
  alert: CircleExclamationPoint,
  antenna: RadioTower,
  arrow: ArrowRight,
  battery: BatteryMedium,
  bolt: Zap,
  box: Package,
  bridge: Bridge,
  camera: Video,
  chip: Cpu,
  close: X,
  crater: CircleDotDashed,
  dots: Ellipsis,
  drop: Droplet,
  earth: Globe,
  eye: Eye,
  factory: Factory,
  filter: Fan,
  flag: Flag,
  flame: Flame,
  flask: FlaskConical,
  hammer: Hammer,
  handshake: Handshake,
  hex: Hexagon,
  house: House,
  landing: PlaneLanding,
  leaf: Leaf,
  log: ScrollText,
  minus: Minus,
  mountain: Mountain,
  pause: Pause,
  pick: Pickaxe,
  ping: Crosshair,
  play: Play,
  plus: Plus,
  pod: Satellite,
  question: CircleQuestionMark,
  radio: MessageSquareText,
  recorder: CassetteTape,
  rocket: Rocket,
  ruin: Building,
  search: Search,
  settings: SlidersHorizontal,
  share: Share,
  shield: Shield,
  signal: SatelliteDish,
  snow: Snowflake,
  sprout: Sprout,
  steam: Volcano,
  sun: Sun,
  target: LocateFixed,
  thought: Brain,
  unpowered: ZapOff,
  wind: Wind,
} as const satisfies Readonly<Record<string, IconNode>>;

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
  landing_pad: "landing",
  power_line: "bolt",
  auto_digger: "pick",
  parts_workshop: "factory",
  filter_tower: "filter",
  pod_shell: "pod",
};

const POI_ICON: Readonly<Record<PoiKind, IconName>> = {
  bio_vault: "snow",
  geothermal_vent: "steam",
  clean_spring: "drop",
  tech_ruin: "chip",
  urban_ruin: "ruin",
  refinery_slag: "factory",
  fordable_ruin: "bridge",
  black_box: "recorder",
  alkaline_ridge: "mountain",
  orbital_debris_crater: "crater",
  supply_drop_pod: "box",
};

export function structureIcon(template: StructureView["template"]): IconName {
  return STRUCTURE_ICON[template];
}

export function poiIcon(kind: PoiKind): IconName {
  return POI_ICON[kind];
}

/** Lucide draws on a 24×24 grid with strokes 2 wide. */
export const ICON_GRID = 24;
export const ICON_STROKE = 2;

type Shape = IconNode[number];

function roundedRect(x: number, y: number, w: number, h: number, r: number): string {
  const corner = (dx: number, dy: number): string => `a${String(r)} ${String(r)} 0 0 1 ${String(dx)} ${String(dy)}`;
  return `M${String(x + r)} ${String(y)}h${String(w - 2 * r)}${corner(r, r)}v${String(h - 2 * r)}${corner(-r, r)}h${String(2 * r - w)}${corner(-r, -r)}v${String(2 * r - h)}${corner(r, -r)}z`;
}

function shapePath([tag, attrs]: Shape): string {
  const n = (key: string): number => Number(attrs[key] ?? 0);
  if (tag === "circle") {
    const r = n("r");
    return `M${String(n("cx") - r)} ${String(n("cy"))}a${String(r)} ${String(r)} 0 1 0 ${String(2 * r)} 0a${String(r)} ${String(r)} 0 1 0 ${String(-2 * r)} 0`;
  }
  if (tag === "line") return `M${String(n("x1"))} ${String(n("y1"))}L${String(n("x2"))} ${String(n("y2"))}`;
  if (tag === "rect") return roundedRect(n("x"), n("y"), n("width"), n("height"), n("rx"));
  if (tag === "polyline" || tag === "polygon") return `M${String(attrs["points"] ?? "")}${tag === "polygon" ? "z" : ""}`;
  return String(attrs["d"] ?? "");
}

const PATHS = new Map<IconName, string>();

/** The whole icon as one SVG path. A shape may open with a relative `m`, so each starts again from the origin. */
export function iconPath(name: IconName): string {
  const known = PATHS.get(name);
  if (known !== undefined) return known;
  const node: IconNode = ICONS[name];
  const path = node.map((shape) => `M0 0${shapePath(shape)}`).join("");
  PATHS.set(name, path);
  return path;
}

/** Draws an icon centred on `(cx, cy)`, `size` pixels across. */
export function drawIcon(ctx: Canvas2DSink, name: IconName, cx: number, cy: number, size: number, color: string): void {
  const k = size / ICON_GRID;
  ctx.save();
  ctx.translate(cx - size / 2, cy - size / 2);
  ctx.scale(k, k);
  ctx.setStroke(color, Math.max(1.2 / k, ICON_STROKE));
  ctx.strokePath(iconPath(name));
  ctx.restore();
}
