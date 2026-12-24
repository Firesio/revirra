/** What a node reads of its grid: how far it reaches, what is on it, what is wearing out. Figures, no advice. */

import type { AgentUnit, CatalogueData, H3Index, StructureInstance, WorldState } from "../types/index";
import { busHoldsKwh, isProducer } from "./cell-bus";
import { bearingDegrees, formatCompassDirection, haversineKm } from "./hex-math";
import { gridAt, gridsOf, type PowerGrid } from "./power-grid";

/** Current drifts with the sun: it is told again after this long. */
const REFRESH_MIN = 360;
/** Wear is told in steps, not with every tenth. */
const WEAR_STEP_PCT = 10;

function placeFrom(state: WorldState, unit: AgentUnit, h3Index: H3Index): { readonly km: number; readonly text: string } {
  const here = state.cells[unit.h3Index];
  const there = state.cells[h3Index];
  if (!here || !there || here === there) return { km: 0, text: `h3:${h3Index} (here)` };
  const km = haversineKm(here.lat, here.lon, there.lat, there.lon);
  return { km, text: `h3:${h3Index} (${km.toFixed(1)} km ${formatCompassDirection(bearingDegrees(here.lat, here.lon, there.lat, there.lon))})` };
}

/** The grid under the chassis, or else the widest one its node has a mast on. */
function gridInView(state: WorldState, unit: AgentUnit, catalogue: CatalogueData): PowerGrid | undefined {
  const own = gridsOf(state, catalogue).filter((grid) => grid.masts.some((m) => m.ownerNodeId === unit.nodeId));
  return gridAt(state, unit.h3Index, catalogue) ?? own.sort((a, b) => b.fedBy.size - a.fedBy.size)[0];
}

function describeReach(state: WorldState, unit: AgentUnit, { masts, fedBy }: PowerGrid): string {
  const places = [...fedBy.keys()].map((h3) => placeFrom(state, unit, h3)).sort((a, b) => a.km - b.km);
  const reach = `${String(masts.length)} power_line feed ${String(fedBy.size)} cells, the farthest ${places.at(-1)?.text ?? "none"}`;
  return fedBy.has(unit.h3Index) ? `this cell is on it | ${reach}` : `this cell is off it, its nearest is ${places[0]?.text ?? "none"} | ${reach}`;
}

/** Who else hangs on it, by node: masts and everything else that stands on fed ground. */
function describeOthers(unit: AgentUnit, standing: readonly StructureInstance[]): string {
  const nodes = [...new Set(standing.map((s) => s.ownerNodeId))].filter((nodeId) => nodeId !== unit.nodeId);
  if (nodes.length === 0) return "nothing of another node stands on it";
  return nodes.map((nodeId) => `NODE:${nodeId} has ${standing.filter((s) => s.ownerNodeId === nodeId).map((s) => s.template).join(", ")} on it`).join("; ");
}

function weakest(masts: readonly StructureInstance[]): StructureInstance | undefined {
  return [...masts].sort((a, b) => a.integrityPct - b.integrityPct)[0];
}

export function describeGrid(state: WorldState, unit: AgentUnit, catalogue: CatalogueData): { text: string; key: string } {
  const grid = gridInView(state, unit, catalogue);
  if (!grid) return { text: "none here and none of this node: current ends at the cell of its source", key: "none" };
  const cells = [...grid.fedBy.keys()];
  const standing = Object.values(state.structures).filter((s) => s.status === "OPERATIONAL" && grid.fedBy.has(s.h3Index));
  const makes = standing.filter((s) => isProducer(s, catalogue)).reduce((sum, s) => sum + (s.outputKw ?? 0), 0);
  const banked = standing.reduce((sum, s) => sum + s.storedKwh, 0);
  const worst = weakest(grid.masts);
  const text = [
    describeReach(state, unit, grid),
    `makes ${makes.toFixed(1)} kW, structures take ${(state.cells[cells[0] ?? ""]?.busTakesKw ?? 0).toFixed(1)} kW now, ${(busHoldsKwh(state, cells) + banked).toFixed(1)} kWh in store`,
    ...(worst ? [`its most worn mast ${worst.structureId} at ${worst.integrityPct.toFixed(0)}%, ${placeFrom(state, unit, worst.h3Index).text}`] : []),
    describeOthers(unit, standing),
  ].join(" | ");
  const wear = worst ? Math.floor(worst.integrityPct / WEAR_STEP_PCT) : 0;
  return { text, key: [grid.fedBy.has(unit.h3Index), cells.length, standing.map((s) => s.structureId).join(), wear, Math.floor(state.clock.epochMin / REFRESH_MIN)].join("|") };
}
