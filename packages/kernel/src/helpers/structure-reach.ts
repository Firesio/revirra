/** Which ground a structure works on right now: the cells it feeds, cleans or sours, or how far it carries. */

import type { BiomassGrowthChannelSpec, CatalogueData, EffectChannelSpec, H3Index, HexCell, SensorPrecursorChannelSpec, SoilRemediationChannelSpec, StructureInstance, WorldState } from "../types/index";
import { filteredCells } from "./air-filter";
import { computeWindAlignmentMultiplier } from "./hex-math";
import { cellsOnBus } from "./power-grid";
import { relayAntenna } from "./rf-reach";
import { windAt } from "./sky";

export type ReachKind = "power" | "field" | "radio" | "warning" | "soil" | "plants" | "smoke";

/** By cell, or as a circle of `radiusKm`. */
export interface StructureReach {
  readonly kind: ReachKind;
  readonly cells: readonly H3Index[];
  readonly radiusKm?: number;
}

/** Neighbouring cells lie about this far apart. */
const CELL_SPACING_KM = 2.4;

export const warningRangeKm = ({ scanRadiusHexes }: SensorPrecursorChannelSpec): number => (scanRadiusHexes + 0.5) * CELL_SPACING_KM;

/** From MK-II on, what a structure does for its cell spills over to the land beside it. */
function spillCells(state: WorldState, s: StructureInstance, cell: HexCell, isTaken: (nb: HexCell) => boolean): H3Index[] {
  if (s.tier < 2) return [cell.h3Index];
  return [cell.h3Index, ...cell.neighbors.filter((h3) => { const nb = state.cells[h3]; return nb !== undefined && !nb.isWater && isTaken(nb); })];
}

/** Where most of the fallout comes down. */
function downwindCells(state: WorldState, cell: HexCell, multiplier: number): H3Index[] {
  const { towardDeg } = windAt(state, cell);
  return cell.neighbors.filter((h3) => { const nb = state.cells[h3]; return nb !== undefined && computeWindAlignmentMultiplier(cell, nb, towardDeg, multiplier) >= multiplier; });
}

const soilTakes = (channel: SoilRemediationChannelSpec | BiomassGrowthChannelSpec) => (nb: HexCell): boolean => channel.type === "SoilRemediation" || nb.revivalMetrics.soilHealth >= channel.minSoilHealth;

function reachOf(state: WorldState, s: StructureInstance, cell: HexCell, channel: EffectChannelSpec, catalogue: CatalogueData): StructureReach | undefined {
  switch (channel.type) {
    case "PowerProducer":
    case "PowerStorage":
    case "PowerLine":
      return { kind: "power", cells: cellsOnBus(state, cell.h3Index, catalogue) };
    case "Emission":
      return s.activeBurnFuel ? { kind: "smoke", cells: downwindCells(state, cell, channel.downwindMultiplier) } : undefined;
    case "AirFilter":
      return { kind: "field", cells: [...filteredCells(state, catalogue)].flatMap(([h3, field]) => (field.structureId === s.structureId ? [h3] : [])) };
    case "RfRelay": {
      const antenna = relayAntenna(state, s, catalogue);
      return antenna && { kind: "radio", cells: [], radiusKm: antenna.levelKm };
    }
    case "SensorPrecursor":
      return { kind: "warning", cells: [], radiusKm: warningRangeKm(channel) };
    case "SoilRemediation":
      return { kind: "soil", cells: spillCells(state, s, cell, soilTakes(channel)) };
    case "BiomassGrowth":
      return { kind: "plants", cells: spillCells(state, s, cell, soilTakes(channel)) };
    default:
      return undefined;
  }
}

/** Empty for what works inside its own walls only. */
export function reachesOf(state: WorldState, s: StructureInstance, catalogue: CatalogueData): StructureReach[] {
  const cell = state.cells[s.h3Index];
  if (!cell || s.status !== "OPERATIONAL") return [];
  return (catalogue.designs[s.template]?.channels ?? [])
    .flatMap((channel) => reachOf(state, s, cell, channel, catalogue) ?? [])
    .filter((reach) => reach.cells.length > 0 || reach.radiusKm !== undefined);
}
