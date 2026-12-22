/** What a chassis knows about the ground: its own cell, charted cells and the uncharted edge. */

import type { AgentUnit, HexCell, MaterialRecord, WorldState } from "@revirra/kernel";

const MAX_KNOWN_CELLS = 8;
const MAX_BEARINGS = 4;
const MAX_EDGE_CELLS = 3;

export function formatMaterials(record: MaterialRecord, limit?: number): string {
  return Object.entries(record)
    .filter(([, q]) => typeof q === "number" && q > 0)
    .slice(0, limit)
    .map(([m, q]) => `${m}:${String(Math.round(q ?? 0))}`)
    .join(", ");
}

export function formatPoi(cell: HexCell): string {
  if (!cell.poi) return "";
  if (cell.poi.type === "bio_vault") {
    return cell.poi.intactCryoCore
      ? `bio_vault — CRYO-CORE INTACT (4.5 kWh, ${String(cell.poi.bioSamplesRemaining ?? 0)} viable bio_samples; salvage strips cryo-bus and permanently kills remaining capsules)`
      : "bio_vault — CRYO-BUS STRIPPED, SAMPLES NECROTIC";
  }
  const cache = cell.poi.precisionPartsCache !== undefined ? ` precision_parts:${String(cell.poi.precisionPartsCache)}` : "";
  return `${cell.poi.type}${cache}`;
}

function bearing(from: HexCell, to: HexCell): string {
  const dirs = ["E", "NE", "N", "NW", "W", "SW", "S", "SE"] as const;
  const idx = ((Math.round((Math.atan2(to.lat - from.lat, to.lon - from.lon) / Math.PI) * 4) % 8) + 8) % 8;
  return dirs[idx] ?? "N";
}

const isPassable = (c: HexCell): boolean => !c.isWater || c.fordableRuin;

function formatKnownCell(cur: HexCell, c: HexCell, isAdjacent: boolean): string {
  const vault = c.poi?.type === "bio_vault" ? (c.poi.intactCryoCore ? "(CRYO_INTACT)" : "(STRIPPED)") : "";
  const tags = [
    c.fordableRuin ? "FORD" : c.isWater ? "DEEP_WATER" : "",
    c.poi ? `POI:${c.poi.type}${vault}` : "",
    formatMaterials(c.resources, 3),
  ].filter((t) => t.length > 0);
  const where = isAdjacent ? `adjacent ${bearing(cur, c)}` : bearing(cur, c);
  return `- h3:${c.h3Index} ${where} · ${c.biome} ${String(c.elevationM)} m${tags.length > 0 ? ` · ${tags.join(" · ")}` : ""}`;
}

export function formatKnownCells(state: WorldState, unit: AgentUnit, known: ReadonlySet<string>): string {
  const cur = state.cells[unit.h3Index];
  if (!cur) return "";
  const adjacent = new Set(cur.neighbors);
  const worth = (c: HexCell): number =>
    (adjacent.has(c.h3Index) ? 6 : 0) + (c.poi ? 10 : 0) + (c.fordableRuin ? 5 : 0) + Object.keys(c.resources).length;
  const lines = Array.from(known)
    .map((h3) => state.cells[h3])
    .filter((c): c is HexCell => c !== undefined && c.h3Index !== cur.h3Index)
    .sort((a, b) => worth(b) - worth(a))
    .slice(0, MAX_KNOWN_CELLS)
    .map((c) => formatKnownCell(cur, c, adjacent.has(c.h3Index)));
  return lines.length > 0 ? `\n${lines.join("\n")}` : "";
}

export function formatUncharted(state: WorldState, unit: AgentUnit, known: ReadonlySet<string>): string {
  const cur = state.cells[unit.h3Index];
  if (!cur) return "";
  const uncharted = (c: HexCell): HexCell[] =>
    c.neighbors.map((id) => state.cells[id]).filter((n): n is HexCell => n !== undefined && isPassable(n) && !known.has(n.h3Index));
  const near = uncharted(cur).slice(0, MAX_BEARINGS).map((n) => `h3:${n.h3Index} (${bearing(cur, n)})`);
  if (near.length > 0) return near.join(" | ");
  return Array.from(known)
    .map((id) => state.cells[id])
    .filter((c): c is HexCell => c !== undefined && c.h3Index !== cur.h3Index && isPassable(c))
    .map((cell) => ({ cell, open: uncharted(cell).length }))
    .filter((e) => e.open > 0)
    .sort((a, b) => b.open - a.open)
    .slice(0, MAX_EDGE_CELLS)
    .map((e) => `beyond h3:${e.cell.h3Index} (${bearing(cur, e.cell)}, ${String(e.open)} cells)`)
    .join(" | ");
}
