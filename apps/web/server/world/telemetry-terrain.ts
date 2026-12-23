/** What a chassis knows about the ground: its own cell, charted cells and the uncharted edge. */

import { MAX_DRIVE_KM, bearingDegrees, formatCompassDirection, formatLoad, haversineKm, soilPhOf, type AgentUnit, type HexCell, type WorldState } from "@revirra/kernel";

const MAX_KNOWN_CELLS = 10;
const MAX_BEARINGS = 4;
const MAX_EDGE_CELLS = 3;
/** A landmark or a ford is worth this much of a detour when choosing what to list. */
const LANDMARK_BONUS_KM = 10;

export function formatPoi(cell: HexCell): string {
  if (!cell.poi) return "";
  if (cell.poi.type === "bio_vault") {
    return cell.poi.intactCryoCore
      ? `bio_vault — CRYO-CORE INTACT (4.5 kWh, ${String(cell.poi.bioSamplesRemaining ?? 0)} viable bio_samples; salvage strips cryo-bus and permanently kills remaining capsules)`
      : "bio_vault — CRYO-BUS STRIPPED, SAMPLES NECROTIC";
  }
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

function formatCell(from: HexCell, c: HexCell, extra: readonly string[] = []): string {
  const vault = c.poi?.type === "bio_vault" ? (c.poi.intactCryoCore ? " (cryo-core intact)" : " (stripped)") : "";
  const facts = [
    `${c.biome} ${String(c.elevationM)} m`,
    c.fordableRuin ? "ford" : c.isWater ? "deep water" : "",
    c.poi ? `${c.poi.type}${vault}` : "",
    formatLoad(c.resources),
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
    text: `\n${listed.map((c) => formatCell(cur, c)).join("\n")}${rest > 0 ? `\n- and ${String(rest)} more charted within ${String(MAX_DRIVE_KM)} km` : ""}`,
    key: JSON.stringify([cur.h3Index, listed.map((c) => [c.h3Index, Object.keys(c.resources), c.poi?.intactCryoCore])]),
  };
}

function presenceOn(state: WorldState, unit: AgentUnit, h3Index: string): string[] {
  const structures = Object.values(state.structures).filter((s) => s.h3Index === h3Index).map((s) => `${s.template} ${s.structureId} (NODE:${s.ownerNodeId})`);
  const chassis = Object.values(state.agents).filter((a) => a.h3Index === h3Index && a.agentId !== unit.agentId && a.lifecycleState !== "DESTROYED" && !a.transit).map((a) => `chassis ${a.callsign}`);
  const wrecks = Object.values(state.wrecks).filter((w) => w.h3Index === h3Index).map((w) => `wreck ${w.wreckId}`);
  return [...structures, ...chassis, ...wrecks];
}

/** Every cell of a scan, with what stands on it. */
export function formatScan(state: WorldState, unit: AgentUnit, scanned: readonly string[]): string {
  const cur = state.cells[unit.h3Index];
  if (!cur) return "";
  return scanned.flatMap((h3) => state.cells[h3] ?? []).map((c) => formatCell(cur, c, [...(c.isWater ? [] : [`soil pH ${soilPhOf(c.revivalMetrics.soilHealth).toFixed(1)}`]), ...presenceOn(state, unit, c.h3Index)])).join("\n");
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
