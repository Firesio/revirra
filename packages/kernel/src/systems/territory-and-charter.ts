import { filteredCells } from "../helpers/air-filter";
import { collectHexRing } from "../helpers/hex-math";
import { emitEvent, isNodeAuthorizedForStructure } from "../helpers/state-utils";
import type {
  CatalogueData,
  DomainEvent,
  H3Index,
  StructureInstance,
  WorldState,
} from "../types/index";
import {
  evaluateEqMilestones,
  findNodeAnchorHex,
  findNodeBestShelterTier,
} from "./eqa-milestones";

export { findNodeAnchorHex, findNodeBestShelterTier };

/** Mean area of one H3 Res 7 cell. */
export const CELL_AREA_KM2 = 5.161;
const PERIMETER_ALERT_THROTTLE_MIN = 60;

export interface TerritoryCellInfo {
  readonly ownerNodeId: string;
  readonly gridTag?: string;
  /** How full the field over it is, 0..1. */
  readonly strength: number;
  readonly isGreen: boolean;
}

export interface HabitableNodeStats {
  readonly id: string;
  readonly greenHexCount: number;
  readonly largestCluster: number;
  readonly habitableKm2: number;
  readonly territoryHexCount: number;
  readonly nodeIds: string[];
}

/**
 * Whose ground is whose, read off the air: a cell belongs to whoever keeps up the filter field over it, for as long as it
 * holds. Nothing else that stands on it makes it anybody's.
 */
export function computeOperationalTerritory(state: WorldState, catalogue: CatalogueData): Record<H3Index, TerritoryCellInfo> {
  const territory: Record<H3Index, TerritoryCellInfo> = {};
  for (const [h3, { structureId, strength }] of filteredCells(state, catalogue)) {
    const tower = state.structures[structureId];
    if (!tower) continue;
    territory[h3] = { ownerNodeId: tower.ownerNodeId, ...(tower.gridTag ? { gridTag: tower.gridTag } : {}), strength, isGreen: state.cells[h3]?.isGreenHex === true };
  }
  return territory;
}

/** Cells held by one node: everything under its fields, and the living part of what it holds or revived. */
interface NodeGround {
  territoryHexCount: number;
  readonly living: H3Index[];
}

export function computeHabitableStats(state: WorldState, catalogue: CatalogueData): {
  byNode: Record<string, HabitableNodeStats>;
  byGridTag: Record<string, HabitableNodeStats>;
} {
  const ground = groundByNode(state, catalogue);
  const byNode: Record<string, HabitableNodeStats> = {};
  for (const nodeId of ground.keys()) {
    byNode[nodeId] = buildStatsForNodes(state, ground, nodeId, [nodeId]);
  }
  const byGridTag: Record<string, HabitableNodeStats> = {};
  for (const [tag, members] of Object.entries(collectGridTagMembers(state))) {
    byGridTag[tag] = buildStatsForNodes(state, ground, tag, members);
  }
  return { byNode, byGridTag };
}

function groundByNode(state: WorldState, catalogue: CatalogueData): Map<string, NodeGround> {
  const ground = new Map<string, NodeGround>();
  const of = (nodeId: string): NodeGround => {
    const entry = ground.get(nodeId) ?? { territoryHexCount: 0, living: [] };
    ground.set(nodeId, entry);
    return entry;
  };
  for (const a of Object.values(state.agents)) of(a.nodeId);
  for (const s of Object.values(state.structures)) of(s.ownerNodeId);
  for (const [h3, info] of Object.entries(computeOperationalTerritory(state, catalogue))) {
    of(info.ownerNodeId).territoryHexCount += 1;
    if (info.isGreen) of(info.ownerNodeId).living.push(h3);
  }
  for (const cell of Object.values(state.cells)) {
    if (cell.isGreenHex && cell.revivedByNodeId) of(cell.revivedByNodeId).living.push(cell.h3Index);
  }
  return ground;
}

function collectGridTagMembers(state: WorldState): Record<string, string[]> {
  const map: Record<string, Set<string>> = {};
  const add = (tag: string | undefined, nodeId: string): void => {
    if (!tag) return;
    const set = map[tag] ?? new Set<string>();
    set.add(nodeId);
    map[tag] = set;
  };
  for (const a of Object.values(state.agents)) add(a.gridTag, a.nodeId);
  for (const s of Object.values(state.structures)) add(s.gridTag, s.ownerNodeId);
  const out: Record<string, string[]> = {};
  for (const [tag, set] of Object.entries(map)) out[tag] = Array.from(set);
  return out;
}

function buildStatsForNodes(
  state: WorldState,
  ground: ReadonlyMap<string, NodeGround>,
  id: string,
  nodeIds: string[],
): HabitableNodeStats {
  const held = nodeIds.flatMap((nodeId) => ground.get(nodeId) ?? []);
  const living = new Set(held.flatMap((g) => g.living));
  return {
    id,
    greenHexCount: living.size,
    largestCluster: computeLargestGreenCluster(state, living),
    habitableKm2: Number((living.size * CELL_AREA_KM2).toFixed(2)),
    territoryHexCount: held.reduce((sum, g) => sum + g.territoryHexCount, 0),
    nodeIds,
  };
}

export function computeLargestGreenCluster(
  state: WorldState,
  greenSet: Set<H3Index>,
): number {
  const visited = new Set<H3Index>();
  let largest = 0;
  for (const start of greenSet) {
    if (visited.has(start)) continue;
    const size = bfsClusterSize(state, start, greenSet, visited);
    if (size > largest) largest = size;
  }
  return largest;
}

function bfsClusterSize(
  state: WorldState,
  start: H3Index,
  greenSet: Set<H3Index>,
  visited: Set<H3Index>,
): number {
  const queue: H3Index[] = [start];
  visited.add(start);
  let count = 0;
  while (queue.length > 0) {
    const cur = queue.shift();
    if (!cur) continue;
    count += 1;
    const cell = state.cells[cur];
    if (!cell) continue;
    for (const nb of cell.neighbors) {
      if (greenSet.has(nb) && !visited.has(nb)) {
        visited.add(nb);
        queue.push(nb);
      }
    }
  }
  return count;
}

export function runTerritoryAndCharterSystem(
  state: WorldState,
  events: DomainEvent[],
): void {
  checkPerimeterIntrusions(state, events);
  evaluateEqMilestones(state, events);
}

function checkPerimeterIntrusions(state: WorldState, events: DomainEvent[]): void {
  const throttle = pruneAlertThrottle(state);
  for (const s of Object.values(state.structures)) {
    if (s.status !== "OPERATIONAL" || (s.template !== "sensor_mast" && s.template !== "shelter_repair_bay")) {
      continue;
    }
    const radius = s.template === "sensor_mast" ? (s.tier >= 2 ? 3 : 2) : 1;
    alertForeignUnitsInRing(state, s, new Set(collectHexRing(state, s.h3Index, radius)), throttle, events);
  }
}

function pruneAlertThrottle(state: WorldState): Record<string, number> {
  const cutoff = state.clock.epochMin - PERIMETER_ALERT_THROTTLE_MIN;
  const fresh = Object.entries(state.perimeterAlertThrottle ?? {}).filter(([, at]) => at > cutoff);
  const throttle = Object.fromEntries(fresh);
  state.perimeterAlertThrottle = throttle;
  return throttle;
}

function alertForeignUnitsInRing(
  state: WorldState,
  s: StructureInstance,
  covered: Set<H3Index>,
  throttle: Record<string, number>,
  events: DomainEvent[],
): void {
  for (const intruder of Object.values(state.agents)) {
    if (
      intruder.lifecycleState === "DESTROYED" ||
      !covered.has(intruder.h3Index) ||
      isNodeAuthorizedForStructure(intruder, s)
    ) {
      continue;
    }
    const key = `${s.ownerNodeId}:${intruder.agentId}`;
    if (throttle[key] !== undefined) {
      continue;
    }
    throttle[key] = state.clock.epochMin;
    emitEvent(state, events, {
      type: "PERIMETER_INTRUSION",
      targetNodeId: s.ownerNodeId,
      structureId: s.structureId,
      h3Index: intruder.h3Index,
      summary: `[PERIMETER_ALERT] Foreign unit ${intruder.callsign} (NODE:${intruder.nodeId}) entered ${s.template} perimeter @ h3:${intruder.h3Index}`,
      data: { ownerNodeId: s.ownerNodeId, intruderNodeId: intruder.nodeId, intruderAgentId: intruder.agentId },
    });
  }
}
