/** What a chassis reads of the filtered air around it: who filters what, and how well. Figures, no advice. */

import { fullFieldKw, reserveRoomKwh, residueRoomKg } from "../channels/air-filter-channel";
import type { AgentUnit, AirFilterChannelSpec, CatalogueData, CellFilter, HexCell, StructureInstance, WorldState } from "../types/index";
import { dustLeftAt, fieldLinks, filteredCells } from "./air-filter";
import { bearingDegrees, formatCompassDirection, haversineKm } from "./hex-math";
import { getMaterialQty } from "./state-utils";

/** The glow of a field is seen from this far. */
const GLOW_SEEN_KM = 12;
const STRENGTH_STEP = 0.2;

const pct = (share: number): string => `${String(Math.round(share * 100))}%`;

function wayTo(from: HexCell, to: HexCell): { readonly km: number; readonly text: string } {
  const km = haversineKm(from.lat, from.lon, to.lat, to.lon);
  return { km, text: `${km.toFixed(1)} km ${formatCompassDirection(bearingDegrees(from.lat, from.lon, to.lat, to.lon))}` };
}

function joinedWith(state: WorldState, tower: StructureInstance, catalogue: CatalogueData): StructureInstance[] {
  return fieldLinks(state, catalogue).flatMap(({ from, to }) => (from === tower ? [to] : to === tower ? [from] : []));
}

/** Ground kept by each node, of all that the joined fields filter. */
function describeKeepers(state: WorldState, fields: ReadonlyMap<string, CellFilter>): string {
  const cells = new Map<string, number>();
  for (const { structureId } of fields.values()) {
    const nodeId = state.structures[structureId]?.ownerNodeId;
    if (nodeId) cells.set(nodeId, (cells.get(nodeId) ?? 0) + 1);
  }
  return [...cells].map(([nodeId, count]) => `NODE:${nodeId} filters ${String(count)} cells`).join(", ");
}

function describeFieldHere(state: WorldState, cell: HexCell, field: CellFilter, tower: StructureInstance, catalogue: CatalogueData): string {
  const own = tower.h3Index === cell.h3Index;
  const mast = state.cells[tower.h3Index];
  const where = own || !mast ? "on this cell" : wayTo(cell, mast).text;
  const joined = joinedWith(state, tower, catalogue).map((s) => `${s.structureId} of NODE:${s.ownerNodeId}`);
  return [
    `filtered by filter_tower ${tower.structureId} of NODE:${tower.ownerNodeId} (${where}), field at ${pct(field.strength)}: it takes ${pct(1 - dustLeftAt(cell))} of the acid out of what drifts in at the rim, more further in`,
    ...(joined.length > 0 ? [`joined with the field of ${joined.join(", ")}`] : []),
  ].join(" | ");
}

export function describeAir(state: WorldState, unit: AgentUnit, catalogue: CatalogueData): { text: string; key: string } {
  const cell = state.cells[unit.h3Index];
  if (!cell) return { text: "", key: "" };
  const fields = filteredCells(state, catalogue);
  const near = new Map([...fields].filter(([h3]) => { const at = state.cells[h3]; return at !== undefined && wayTo(cell, at).km <= GLOW_SEEN_KM; }));
  const here = fields.get(cell.h3Index);
  const tower = here && state.structures[here.structureId];
  const nearest = [...near.keys()].flatMap((h3) => state.cells[h3] ?? []).sort((a, b) => wayTo(cell, a).km - wayTo(cell, b).km)[0];
  const text = here && tower
    ? describeFieldHere(state, cell, here, tower, catalogue)
    : `nothing filters the air here${nearest ? ` | a field glows ${wayTo(cell, nearest).text}, at h3:${nearest.h3Index}` : ""}`;
  const around = near.size > 0 ? ` | within ${String(GLOW_SEEN_KM)} km ${describeKeepers(state, near)}` : "";
  return { text: `${text}${around}`, key: [here?.structureId, Math.round((here?.strength ?? 0) / STRENGTH_STEP), describeKeepers(state, near), here ? "" : nearest?.h3Index].join("|") };
}

/** The data plate of a tower, read with `inspect`. */
export function describeTower(state: WorldState, s: StructureInstance, spec: AirFilterChannelSpec, catalogue: CatalogueData): string {
  const { residue } = catalogue;
  const holdsKg = spec.holdsKg * s.tier;
  const heldKg = getMaterialQty(s.storageInventory, "acid_residue");
  const reserve = spec.reserveKwh * s.tier - reserveRoomKwh(s, spec);
  const joined = joinedWith(state, s, catalogue).map((o) => `${o.structureId} of NODE:${o.ownerNodeId} at h3:${o.h3Index}`);
  const kept = [...filteredCells(state, catalogue).values()].filter((f) => f.structureId === s.structureId).length;
  const stop = residueRoomKg(s, spec) <= 0 ? "DOWN: the hopper is full · " : (s.fieldStrength ?? 0) <= 0 ? "DOWN: no current on this cell · " : "";
  return [
    `${stop}field at ${pct(s.fieldStrength ?? 0)} over ${String(kept)} cells, ${joined.length > 0 ? `joined with ${joined.join(", ")}` : `no other field open to it within ${String(spec.spanKm)} km`}`,
    `draws ${fullFieldKw(spec, 0).toFixed(2)} kW in clear air and up to ${fullFieldKw(spec, 1).toFixed(1)} under fog or dust, ${reserve.toFixed(1)} of ${String(spec.reserveKwh * s.tier)} kWh in its capacitors`,
    `acid_residue ${heldKg.toFixed(0)} of ${String(holdsKg)} kg; 1 kg neutralizer_chem in the hopper binds ${String(residue.boundPerChemKg)} kg of it to aggregate, in the open it seeps into the soil`,
  ].join(" · ");
}
