/** What a chassis knows about the ground: its own cell, charted cells and the uncharted edge. */

import { cellCentre } from "./earth-grid.ts";
import { CATALOGUE } from "@revirra/catalogue";
import { clearDayKwh, describeCover, marksKnownTo, nameStructure, fogOver, wrapUntrustedRf, MAX_DRIVE_KM, bearingDegrees, formatCompassDirection, formatLoad, haversineKm, soilPhOf, type AgentUnit, type HexCell, type WorldState } from "@revirra/kernel";

const MAX_KNOWN_CELLS = 10;
const MAX_BEARINGS = 4;
const MAX_EDGE_CELLS = 3;
/** A landmark or a ford is worth this much of a detour when choosing what to list. */
const LANDMARK_BONUS_KM = 10;

export function formatPoi(cell: HexCell): string {
  if (!cell.poi) return "";
  if (cell.poi.type === "bio_vault") {
    return cell.poi.intactCryoCore
      ? `bio_vault — CRYO-CORE INTACT (4.5 kWh, ${String(cell.poi.bioSamplesRemaining ?? 0)} viable capsules of ${cell.poi.seedKind ?? "seed_moss"}, scavenge lifts one unharmed; salvage strips the cryo-bus and kills all that are left)`
      : "bio_vault — CRYO-BUS STRIPPED, SAMPLES NECROTIC";
  }
  if (cell.poi.type === "black_box") return `black_box, inspect reads its route log`;
  const parts = cell.poi.precisionPartsCache ?? 0;
  return `${cell.poi.type}${parts > 0 ? `, ${String(parts)} precision_parts to scavenge` : ""}`;
}

function bearing(from: HexCell, to: HexCell): string {
  return formatCompassDirection(bearingDegrees(from.lat, from.lon, to.lat, to.lon));
}

const kmBetween = (a: HexCell, b: HexCell): number => haversineKm(a.lat, a.lon, b.lat, b.lon);

const isPassable = (c: HexCell): boolean => !c.isWater || c.fordableRuin;

function describePosition(from: HexCell, c: HexCell): string {
  if (c.h3Index === from.h3Index) return "here";
  return from.neighbors.includes(c.h3Index) ? `adjacent ${bearing(from, c)}` : `${bearing(from, c)} ${kmBetween(from, c).toFixed(1)} km`;
}

/** Vapour and water lie by this, not by the height above the sea. */
export function describeRelief({ reliefM }: HexCell): string {
  if (reliefM === 0) return "as high as the land around";
  return `${String(Math.abs(reliefM))} m ${reliefM > 0 ? "over" : "under"} the land around`;
}

/** From here on a crest stands out from the land around it. */
const STRONG_WIND_INDEX = 0.4;

function describeStrongWind(state: WorldState, cell: HexCell): string {
  const turbine = CATALOGUE.designs.wind_turbine?.channels.find((c) => c.type === "PowerProducer");
  return turbine?.type === "PowerProducer" && !cell.isWater && cell.windIndex >= STRONG_WIND_INDEX ? `strong wind, about ${clearDayKwh(state, cell, turbine).toFixed(0)} kWh a day for a wind_turbine` : "";
}

function formatCell(state: WorldState, from: HexCell, c: HexCell, extra: readonly string[] = []): string {
  const vault = c.poi?.type === "bio_vault" ? (c.poi.intactCryoCore ? " (cryo-core intact)" : " (stripped)") : "";
  const facts = [
    `${c.biome} ${String(c.elevationM)} m, ${describeRelief(c)}`,
    c.fordableRuin ? "ford" : c.isWater ? "deep water" : "",
    c.poi ? `${c.poi.type}${vault}` : "",
    formatLoad(c.resources),
    describeCover(c),
    describeStrongWind(state, c),
    ...extra,
  ].filter((t) => t.length > 0);
  return `- h3:${c.h3Index} ${describePosition(from, c)} · ${facts.join(" · ")}`;
}

/** Charted ground within one drive, without the cell underfoot. */
function chartedNearby(state: WorldState, cur: HexCell, known: ReadonlySet<string>): HexCell[] {
  return Array.from(known, (h3) => state.cells[h3])
    .filter((c): c is HexCell => c !== undefined && c.h3Index !== cur.h3Index && kmBetween(cur, c) <= MAX_DRIVE_KM);
}

export interface KnownCells {
  readonly text: string;
  /** Changes when there is something else to know, not whenever somebody digs. */
  readonly key: string;
}

/** The nearest charted cells, landmarks and fords preferred. */
export function describeKnownCells(state: WorldState, unit: AgentUnit, known: ReadonlySet<string>): KnownCells {
  const cur = state.cells[unit.h3Index];
  const nearby = cur ? chartedNearby(state, cur, known) : [];
  if (!cur || nearby.length === 0) return { text: "", key: "" };
  const rank = (c: HexCell): number => kmBetween(cur, c) - (c.poi || c.fordableRuin ? LANDMARK_BONUS_KM : 0);
  const listed = nearby.sort((a, b) => rank(a) - rank(b)).slice(0, MAX_KNOWN_CELLS);
  const rest = nearby.length - listed.length;
  return {
    text: `\n${listed.map((c) => formatCell(state, cur, c)).join("\n")}${rest > 0 ? `\n- and ${String(rest)} more charted within ${String(MAX_DRIVE_KM)} km` : ""}`,
    key: JSON.stringify([cur.h3Index, listed.map((c) => [c.h3Index, Object.keys(c.resources), c.poi?.intactCryoCore])]),
  };
}

const MAX_MARKS_LISTED = 8;
const MAX_MARK_CHARS = 140;

/** What others said about places within one drive, newest first. The words are theirs, so they stay fenced. */
export function describeMarks(state: WorldState, unit: AgentUnit): KnownCells {
  const cur = cellCentre(unit.h3Index);
  const near = marksKnownTo(state, unit).flatMap((mark) => {
    const at = cellCentre(mark.h3Index);
    const km = haversineKm(cur.lat, cur.lon, at.lat, at.lon);
    return km <= MAX_DRIVE_KM ? [{ mark, where: km < 0.1 ? "here" : `${formatCompassDirection(bearingDegrees(cur.lat, cur.lon, at.lat, at.lon))} ${km.toFixed(1)} km` }] : [];
  }).slice(0, MAX_MARKS_LISTED);
  const lines = near.map(({ mark, where }) => {
    const hours = Math.round((state.clock.epochMin - mark.epochMin) / 60);
    return `- h3:${mark.h3Index} ${where}, ${String(hours)}h ago: ${wrapUntrustedRf(`${mark.byCallsign} // NODE:${mark.byNodeId}`, mark.text.slice(0, MAX_MARK_CHARS))}`;
  });
  return { text: lines.length > 0 ? `\n${lines.join("\n")}` : "", key: near.map(({ mark }) => mark.markId).join() };
}

function presenceOn(state: WorldState, unit: AgentUnit, h3Index: string): string[] {
  const structures = Object.values(state.structures).filter((s) => s.h3Index === h3Index).map(nameStructure);
  const chassis = Object.values(state.agents).filter((a) => a.h3Index === h3Index && a.agentId !== unit.agentId && a.lifecycleState !== "DESTROYED" && !a.transit).map((a) => `chassis ${a.callsign}`);
  const wrecks = Object.values(state.wrecks).filter((w) => w.h3Index === h3Index).map((w) => `wreck ${w.wreckId}`);
  return [...structures, ...chassis, ...wrecks];
}

/** A column of soot stands high above the haze: from this far one sees who burns something. */
const SMOKE_SEEN_KM = 12;
const MAX_SMOKES = 4;

export function describeSmoke(state: WorldState, unit: AgentUnit): KnownCells {
  const here = cellCentre(unit.h3Index);
  const cell = state.cells[unit.h3Index];
  if (cell && fogOver(state, cell)) return { text: "", key: "" };
  const seen = Object.values(state.structures).filter((s) => s.template === "slag_burner" && (s.outputKw ?? 0) > 0 && s.h3Index !== unit.h3Index).flatMap((s) => {
    const at = cellCentre(s.h3Index);
    const km = haversineKm(here.lat, here.lon, at.lat, at.lon);
    return km <= SMOKE_SEEN_KM ? [{ s, km, text: `smoke of a burning slag_burner ${formatCompassDirection(bearingDegrees(here.lat, here.lon, at.lat, at.lon))} ${km.toFixed(0)} km, h3:${s.h3Index}` }] : [];
  }).sort((a, b) => a.km - b.km).slice(0, MAX_SMOKES);
  return { text: seen.map((one) => one.text).join(" | "), key: seen.map(({ s }) => s.structureId).join() };
}

/** Every cell of a scan, with what stands on it. */
export function formatScan(state: WorldState, unit: AgentUnit, scanned: readonly string[]): string {
  const cur = state.cells[unit.h3Index];
  if (!cur) return "";
  return scanned.flatMap((h3) => state.cells[h3] ?? []).map((c) => formatCell(state, cur, c, [...(c.isWater ? [] : [`soil pH ${soilPhOf(c.revivalMetrics.soilHealth).toFixed(1)}`]), ...presenceOn(state, unit, c.h3Index)])).join("\n");
}

export function formatUncharted(state: WorldState, unit: AgentUnit, known: ReadonlySet<string>): string {
  const cur = state.cells[unit.h3Index];
  if (!cur) return "";
  const uncharted = (c: HexCell): HexCell[] =>
    c.neighbors.map((id) => state.cells[id]).filter((n): n is HexCell => n !== undefined && isPassable(n) && !known.has(n.h3Index));
  const near = uncharted(cur).slice(0, MAX_BEARINGS).map((n) => `h3:${n.h3Index} (${bearing(cur, n)})`);
  if (near.length > 0) return near.join(" | ");
  return chartedNearby(state, cur, known)
    .filter((c) => isPassable(c) && uncharted(c).length > 0)
    .sort((a, b) => kmBetween(cur, a) - kmBetween(cur, b))
    .slice(0, MAX_EDGE_CELLS)
    .map((c) => `beyond h3:${c.h3Index} (${describePosition(cur, c)})`)
    .join(" | ");
}
