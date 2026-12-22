import { collectHexRing } from "../helpers/hex-math";
import { emitEvent, hasLandingPad, isNodeAuthorizedForStructure } from "../helpers/state-utils";
import type {
  AgentUnit,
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
const RADIUS_TWO_TEMPLATES = new Set(["sensor_mast", "radio_relay"]);
const RADIUS_ONE_TEMPLATES = new Set([
  "solar_pad",
  "storage_depot",
  "shelter_repair_bay",
  "geothermal_tap",
  "wind_turbine",
  "battery_bank",
  "soil_neutralizer",
  "seed_bed",
  "water_condenser",
]);
const TIER_BONUS_TEMPLATES = new Set([
  "solar_pad",
  "geothermal_tap",
  "wind_turbine",
  "battery_bank",
  "slag_burner",
  "radio_relay",
  "sensor_mast",
]);

export interface TerritoryCellInfo {
  readonly ownerNodeId: string;
  readonly gridTag?: string;
  readonly sourceStructureId?: string;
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

function structureTerritoryRadius(s: StructureInstance): number {
  const base = RADIUS_TWO_TEMPLATES.has(s.template)
    ? 2
    : RADIUS_ONE_TEMPLATES.has(s.template)
      ? 1
      : 0;
  if (base === 0) {
    return 0;
  }
  return s.tier >= 2 && TIER_BONUS_TEMPLATES.has(s.template) ? base + 1 : base;
}

export function computeOperationalTerritory(
  state: WorldState,
): Record<H3Index, TerritoryCellInfo> {
  const territory: Record<H3Index, TerritoryCellInfo> = {};
  for (const s of Object.values(state.structures)) {
    if (s.status !== "OPERATIONAL") {
      continue;
    }
    const radius = structureTerritoryRadius(s);
    if (radius <= 0) {
      continue;
    }
    for (const h3 of collectHexRing(state, s.h3Index, radius)) {
      const cell = state.cells[h3];
      if (!cell || territory[h3]) {
        continue;
      }
      territory[h3] = {
        ownerNodeId: s.ownerNodeId,
        ...(s.gridTag ? { gridTag: s.gridTag } : {}),
        sourceStructureId: s.structureId,
        isGreen: cell.isGreenHex,
      };
    }
  }
  mergeRevivedGreenCells(state, territory);
  return territory;
}

function mergeRevivedGreenCells(
  state: WorldState,
  territory: Record<H3Index, TerritoryCellInfo>,
): void {
  for (const cell of Object.values(state.cells)) {
    if (!cell.isGreenHex || !cell.revivedByNodeId) {
      continue;
    }
    const existing = territory[cell.h3Index];
    if (!existing) {
      territory[cell.h3Index] = { ownerNodeId: cell.revivedByNodeId, isGreen: true };
    } else if (!existing.isGreen) {
      territory[cell.h3Index] = { ...existing, isGreen: true };
    }
  }
}

/** Cells held by one node: everything inside its perimeters, and the living part of what it holds or revived. */
interface NodeGround {
  territoryHexCount: number;
  readonly living: H3Index[];
}

export function computeHabitableStats(state: WorldState): {
  byNode: Record<string, HabitableNodeStats>;
  byGridTag: Record<string, HabitableNodeStats>;
} {
  const ground = groundByNode(state);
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

function groundByNode(state: WorldState): Map<string, NodeGround> {
  const ground = new Map<string, NodeGround>();
  const of = (nodeId: string): NodeGround => {
    const entry = ground.get(nodeId) ?? { territoryHexCount: 0, living: [] };
    ground.set(nodeId, entry);
    return entry;
  };
  for (const a of Object.values(state.agents)) of(a.nodeId);
  for (const s of Object.values(state.structures)) of(s.ownerNodeId);
  for (const [h3, info] of Object.entries(computeOperationalTerritory(state))) {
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

/** The structure whose perimeter bars this unit from building here; the cell under a landing pad stays open to all. */
export function findForeignPerimeter(
  state: WorldState,
  agent: AgentUnit,
  h3Index: H3Index,
): StructureInstance | null {
  if (hasLandingPad(state, h3Index)) {
    return null;
  }
  const sourceId = computeOperationalTerritory(state)[h3Index]?.sourceStructureId;
  const source = sourceId ? state.structures[sourceId] : undefined;
  return source && !isNodeAuthorizedForStructure(agent, source) ? source : null;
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
