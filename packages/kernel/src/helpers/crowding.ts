/** Collectors on one cell stand in each other's light, wind or heat, whoever built them. */

import type { CatalogueData, PowerProducerChannelSpec, StructureInstance, WorldState } from "../types/index";

function countAlike(state: WorldState, s: StructureInstance): number {
  return Object.values(state.structures).filter((other) => other.h3Index === s.h3Index && other.template === s.template && other.status === "OPERATIONAL").length;
}

/** What is left for each: a fire brings its own fuel and shares nothing. */
export function crowdingFactor(state: WorldState, s: StructureInstance, spec: PowerProducerChannelSpec, { power }: CatalogueData): number {
  return spec.kind === "fuel_burn" ? 1 : 1 / (1 + power.crowding * Math.max(0, countAlike(state, s) - 1));
}

const SHARED = { solar: "sun", wind: "wind", geothermal: "heat", fuel_burn: "" } as const;

export function describeCrowding(state: WorldState, s: StructureInstance, spec: PowerProducerChannelSpec, catalogue: CatalogueData): string {
  const factor = crowdingFactor(state, s, spec, catalogue);
  return factor === 1 ? "" : ` · ${String(countAlike(state, s))} of them on this cell take each other's ${SHARED[spec.kind]}: each gives ${String(Math.round(factor * 100))}% of what it would alone`;
}
