/** Where plates are and who can lay hands on them. The text itself is never looked at. */

import type { AgentUnit, H3Index, InscribedPlate, PlateHolder, WorldState } from "../types/index";
import { canNodeAccessStructure } from "./state-utils";

export const MAX_PLATE_CHARS = 280;
export const MAX_PLATES_CARRIED = 12;
export const MAX_PLATES_PER_NODE = 40;
export const MAX_PLATES_IN_SECTOR = 1200;
export const PLATE_STEEL_KG = 2;

function sameHolder(a: PlateHolder, b: PlateHolder): boolean {
  if (a.kind === "unit") return b.kind === "unit" && a.unitId === b.unitId;
  if (a.kind === "ground") return b.kind === "ground" && a.h3Index === b.h3Index;
  return b.kind === "structure" && a.structureId === b.structureId;
}

export function platesHeldBy(state: WorldState, holder: PlateHolder): InscribedPlate[] {
  return Object.values(state.plates).filter((p) => sameHolder(p.holder, holder));
}

export function plateCell(state: WorldState, plate: InscribedPlate): H3Index | undefined {
  switch (plate.holder.kind) {
    case "unit":
      return state.agents[plate.holder.unitId]?.h3Index;
    case "ground":
      return plate.holder.h3Index;
    case "structure":
      return state.structures[plate.holder.structureId]?.h3Index;
  }
}

/** Own cargo, open ground underfoot, or a structure here that is not locked against this unit. */
export function canReachPlate(state: WorldState, agent: AgentUnit, plate: InscribedPlate): boolean {
  if (plateCell(state, plate) !== agent.h3Index) {
    return false;
  }
  if (plate.holder.kind === "unit") {
    return plate.holder.unitId === agent.agentId;
  }
  const keeper = plate.holder.kind === "structure" ? state.structures[plate.holder.structureId] : undefined;
  return keeper === undefined || canNodeAccessStructure(agent, keeper);
}

export function reachablePlates(state: WorldState, agent: AgentUnit): InscribedPlate[] {
  return Object.values(state.plates).filter((p) => canReachPlate(state, agent, p));
}

export function dropPlatesToGround(state: WorldState, holder: PlateHolder, h3Index: H3Index): void {
  for (const plate of platesHeldBy(state, holder)) {
    plate.holder = { kind: "ground", h3Index };
  }
}

/** Makes room for one more: the most weathered plate of a full shelf crumbles first. */
export function makeRoomForPlate(state: WorldState, makerNodeId: string): void {
  const all = Object.values(state.plates);
  const own = all.filter((p) => p.makerNodeId === makerNodeId);
  const shelf = own.length >= MAX_PLATES_PER_NODE ? own : all.length >= MAX_PLATES_IN_SECTOR ? all : [];
  if (shelf.length > 0) {
    const weakest = shelf.reduce((a, b) => (b.integrityPct < a.integrityPct ? b : a));
    delete state.plates[weakest.plateId];
  }
}

/** One plain line of printable text; anything else could fake a separate message once displayed. */
export function normalizePlateText(raw: string): string {
  return raw.replace(/[\p{C}\s]+/gu, " ").trim().slice(0, MAX_PLATE_CHARS);
}
