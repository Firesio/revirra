/** What a viewer reads about one building: how it is doing, what its gauges say and how far it works. */

import { formatMaterial, formatStructure, nodeName } from "./display-format.js";
import type { IconName } from "./icons.js";
import type { GroundView, ReachView, ReadingView, StructureTemplate, StructureView, UnitView, WireView } from "./types.js";
import type { GroundMap } from "./world-state.js";

export const STRUCTURE_NOTE: Readonly<Record<StructureTemplate, string>> = {
  solar_pad: "Clean power while the sun is up.",
  slag_burner: "A lot of power from carbon slag. Its fallout drifts downwind.",
  geothermal_tap: "Steady power from the heat below, day and night.",
  wind_turbine: "Power from the wind, day and night. On a crest it gives several times what it does on flat land.",
  battery_bank: "Keeps power for the night and for storms.",
  radio_relay: "Carries radio beyond the horizon.",
  soil_neutralizer: "Takes the acid out of the soil.",
  seed_bed: "Grows vault seeds until the land lives again.",
  shelter_repair_bay: "Keeps a few robots out of storms and acid fog, first come, first in.",
  storage_depot: "Dry storage for materials. Whoever wants to trade can leave an offer in its locker.",
  sensor_mast: "Tells hours ahead where storms and acid fog are going.",
  water_condenser: "Draws clean water from the haze.",
  landing_pad: "Launches and catches pods, even through acid fog.",
  power_line: "Brings current to the ground around it and on to the next mast. Take it down and all beyond it goes dark.",
  auto_digger: "Digs on its own and leaves the heap in the open, for its owner or whoever comes first.",
  parts_workshop: "Makes precision parts out of copper and silicon.",
  filter_tower: "Pulls acid out of the air around it while it has power. The ground under its field belongs to its owner, and fields of towers near each other join.",
  pod_shell: "What a robot landed in. The panels on it give a little power for some days.",
};

const TIER = { 1: "MK-I", 2: "MK-II", 3: "MK-III" } as const;

export const NEEDS_SUN: ReadonlySet<StructureTemplate> = new Set<StructureTemplate>(["solar_pad", "pod_shell"]);

export interface Condition {
  readonly text: string;
  readonly isWell: boolean;
}

export function conditionOf(st: StructureView, isNight: boolean): Condition {
  if (st.status === "IN_PROGRESS") return { text: `Building, ${String(st.progressPct)}%`, isWell: false };
  if (st.status === "FAULTED") return { text: "Broken", isWell: false };
  if (NEEDS_SUN.has(st.template) && isNight) return { text: "Dark until sunrise", isWell: false };
  return st.isIdle ? { text: "Standing still", isWell: false } : { text: "Running", isWell: true };
}

export function titleOf(st: StructureView): string {
  return `${formatStructure(st.template)}${st.tier > 1 ? ` ${TIER[st.tier]}` : ""}`;
}

/** A gauge as it reads on the page. With a `pct` it is a bar, without one a number. */
export interface Gauge {
  readonly label: string;
  readonly value: string;
  readonly icon: IconName;
  readonly pct?: number;
  /** A high bar is bad news here. */
  readonly isBad?: boolean;
}

interface Dial {
  readonly label: string;
  readonly icon: IconName;
  readonly say: (reading: ReadingView) => string;
  readonly isBar?: boolean;
  readonly isBad?: boolean;
}

const whole = (n: number): string => Math.round(n).toLocaleString("en-US");
const fine = (n: number): string => (n >= 100 ? whole(n) : String(Number(n.toFixed(1))));
const shareOf = ({ amount, most = 1 }: ReadingView): number => Math.max(0, Math.min(1, most > 0 ? amount / most : 0));
const percent = (r: ReadingView): string => `${whole(shareOf(r) * 100)}%`;
const unit = (name: string) => (r: ReadingView): string => `${fine(r.amount)} ${name}`;
const count = (r: ReadingView): string => whole(r.amount);
const outOf = (name: string, isExact: boolean) => (r: ReadingView): string => `${isExact ? "" : "about "}${fine(r.amount)} of ${fine(r.most ?? 0)}${name ? ` ${name}` : ""}`;
const perHour = (r: ReadingView): string => (r.amount <= 0 ? "Nothing" : `${fine(r.amount)} kg/h${r.material ? ` ${formatMaterial(r.material)}` : ""}`);

const DIALS: Readonly<Record<ReadingView["kind"], Dial>> = {
  output_kw: { label: "Gives now", icon: "bolt", say: outOf("kW", true), isBar: true },
  daylight: { label: "Sun on it", icon: "sun", say: percent, isBar: true },
  wind_ms: { label: "Wind", icon: "wind", say: unit("m/s") },
  ground_heat: { label: "Heat below", icon: "steam", say: percent, isBar: true },
  undisturbed: { label: "Left over by others of its kind here", icon: "house", say: percent, isBar: true },
  fuel_kg_h: { label: "Burns", icon: "flame", say: perHour },
  fallout: { label: "Fouls the air here, each hour", icon: "alert", say: percent, isBar: true, isBad: true },
  charge_kwh: { label: "Charge", icon: "battery", say: outOf("kWh", false), isBar: true },
  tank_kwh: { label: "Charge to carry away", icon: "battery", say: outOf("kWh", false), isBar: true },
  bus_cells: { label: "Cells on its grid", icon: "hex", say: count },
  span_km: { label: "Longest wire", icon: "arrow", say: unit("km") },
  field: { label: "Field", icon: "filter", say: percent, isBar: true },
  air_load: { label: "Acid coming in", icon: "alert", say: percent, isBar: true, isBad: true },
  draw_kw: { label: "Needs", icon: "bolt", say: unit("kW") },
  reserve_kwh: { label: "Own reserve", icon: "battery", say: outOf("kWh", false), isBar: true },
  residue_kg: { label: "Acid caught so far", icon: "flask", say: outOf("kg", false), isBar: true, isBad: true },
  range_km: { label: "Carries", icon: "antenna", say: (r) => (r.amount > 0 ? `${whole(r.amount)} km` : "Silent") },
  kept_calls: { label: "Calls it keeps", icon: "radio", say: count },
  lead_hours: { label: "Warns ahead", icon: "signal", say: unit("h") },
  places: { label: "Robots inside", icon: "shield", say: outOf("", true), isBar: true },
  stock_kg: { label: "Filled", icon: "box", say: outOf("kg", false), isBar: true },
  dig_kg_h: { label: "Digs", icon: "pick", say: perHour },
  bench_hours: { label: "Next part", icon: "factory", say: outOf("h", true), isBar: true },
  water_kg_h: { label: "Draws water", icon: "drop", say: unit("kg/h") },
  soil: { label: "Soil healed", icon: "mountain", say: percent, isBar: true },
  soil_needed: { label: "Soil ready for seeds", icon: "mountain", say: percent, isBar: true },
  tailings: { label: "Mining waste in the soil", icon: "alert", say: percent, isBar: true, isBad: true },
  plants: { label: "Plants", icon: "leaf", say: percent, isBar: true },
  seed_kinds: { label: "Kinds growing", icon: "sprout", say: count },
};

/** A gauge this page does not know yet, from a newer server, is left out. */
export function gaugesOf(readings: readonly ReadingView[]): Gauge[] {
  return readings.flatMap((reading) => {
    const dial = Object.entries(DIALS).find(([kind]) => kind === reading.kind)?.[1];
    if (!dial) return [];
    const { label, icon, say, isBar, isBad } = dial;
    return [{ label, icon, value: say(reading), ...(isBar ? { pct: Math.round(shareOf(reading) * 100) } : {}), ...(isBad ? { isBad } : {}) }];
  });
}

/** The colour its ground has on the map and beside the words in the panel. */
export const REACH_RGB: Readonly<Record<ReachView["kind"], string>> = {
  power: "253, 224, 71", field: "103, 232, 249", radio: "167, 139, 250", warning: "56, 189, 248", soil: "226, 232, 160", plants: "74, 222, 128", smoke: "163, 178, 92",
};

const cellsText = (n: number): string => (n === 1 ? "this cell" : `${String(n)} cells`);

export function reachText({ kind, cells, radiusKm = 0 }: ReachView): string {
  const ground = cellsText(cells.length); const km = `${whole(radiusKm)} km`;
  switch (kind) {
    case "power": return `Shares its current over ${ground}`;
    case "field": return `Cleans the air over ${ground}`;
    case "radio": return `Carries calls ${km} over flat ground`;
    case "warning": return `Warns robots up to ${km} away`;
    case "soil": return `Heals the soil of ${ground}`;
    case "plants": return `Grows plants on ${ground}`;
    case "smoke": return `Its smoke comes down on ${cells.length === 1 ? "one cell" : ground} downwind`;
    default: return "";
  }
}

/** The buildings that hang on this one, by wire or by field, with whose they are. */
export function joinedWith(structureId: string, wires: readonly WireView[], ground: GroundMap, units: readonly UnitView[]): { readonly st: StructureView; readonly cell: GroundView; readonly owner: string }[] {
  const ends = wires.flatMap(({ from, to }) => (from.structureId === structureId ? [to] : to.structureId === structureId ? [from] : []));
  return ends.flatMap((end) => {
    const cell = ground.get(end.h3Index); const st = cell?.structures.find((s) => s.id === end.structureId);
    return cell && st ? [{ st, cell, owner: nodeName(st.ownerNodeId, units) }] : [];
  });
}
