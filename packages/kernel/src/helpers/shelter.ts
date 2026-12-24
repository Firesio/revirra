/** Who stands inside a shelter. It has few places, and they belong to whoever drove in first. */

import type { AgentUnit, CatalogueData, StructureInstance, WorldState } from "../types/index";
import { canNodeAccessStructure } from "./state-utils";

/** Each refit adds one place. */
export function shelterPlaces(s: StructureInstance, catalogue: CatalogueData): number {
  const bay = catalogue.designs[s.template]?.channels.find((c) => c.type === "ShelterRetrofitBay");
  return bay?.type === "ShelterRetrofitBay" ? bay.bays + s.tier - 1 : 0;
}

export function unitsInside(state: WorldState, s: StructureInstance): AgentUnit[] {
  return Object.values(state.agents).filter((a) => a.shelteredIn === s.structureId && a.h3Index === s.h3Index && !a.transit && a.lifecycleState !== "DESTROYED");
}

/** Drives in where a place is free. Who is in stays in until it leaves, whatever the owner locks afterwards. */
export function takeShelter(state: WorldState, unit: AgentUnit, catalogue: CatalogueData): StructureInstance | undefined {
  const current = unit.shelteredIn === undefined ? undefined : state.structures[unit.shelteredIn];
  if (current?.h3Index === unit.h3Index && current.status === "OPERATIONAL") return current;
  delete unit.shelteredIn;
  const free = Object.values(state.structures).find(
    (s) => s.h3Index === unit.h3Index && s.status === "OPERATIONAL" && canNodeAccessStructure(unit, s) && unitsInside(state, s).length < shelterPlaces(s, catalogue),
  );
  if (free) unit.shelteredIn = free.structureId;
  return free;
}
