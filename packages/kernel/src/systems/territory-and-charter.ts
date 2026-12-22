import { collectHexRing } from "../helpers/hex-math";
import { emitEvent, isNodeAuthorizedForStructure } from "../helpers/state-utils";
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

export const H3_RES8_HEX_KM2 = 0.7373;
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

export function computeHabitableStats(state: WorldState): {
  byNode: Record<string, HabitableNodeStats>;
  byGridTag: Record<string, HabitableNodeStats>;
} {
  const territory = computeOperationalTerritory(state);
  const nodeIds = collectAllNodeIds(state, territory);
  const byNode: Record<string, HabitableNodeStats> = {};
  for (const nodeId of nodeIds) {
    byNode[nodeId] = buildStatsForNodes(state, territory, nodeId, [nodeId]);
  }
  const byGridTag: Record<string, HabitableNodeStats> = {};
  for (const [tag, members] of Object.entries(collectGridTagMembers(state))) {
    byGridTag[tag] = buildStatsForNodes(state, territory, tag, members);
  }
  return { byNode, byGridTag };
}

function collectAllNodeIds(
  state: WorldState,
  territory: Record<H3Index, TerritoryCellInfo>,
): Set<string> {
  const ids = new Set<string>();
  for (const a of Object.values(state.agents)) ids.add(a.nodeId);
  for (const s of Object.values(state.structures)) ids.add(s.ownerNodeId);
  for (const t of Object.values(territory)) ids.add(t.ownerNodeId);
  return ids;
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
  territory: Record<H3Index, TerritoryCellInfo>,
  id: string,
  nodeIds: string[],
): HabitableNodeStats {
  const nodeSet = new Set(nodeIds);
  let territoryHexCount = 0;
  const greenSet = new Set<H3Index>();
  for (const [h3, info] of Object.entries(territory)) {
    if (nodeSet.has(info.ownerNodeId)) {
      territoryHexCount += 1;
      if (info.isGreen) greenSet.add(h3);
    }
  }
  for (const cell of Object.values(state.cells)) {
    if (cell.isGreenHex && cell.revivedByNodeId && nodeSet.has(cell.revivedByNodeId)) {
      greenSet.add(cell.h3Index);
    }
  }
  const greenHexCount = greenSet.size;
  return {
    id,
    greenHexCount,
    largestCluster: computeLargestGreenCluster(state, greenSet),
    habitableKm2: Number((greenHexCount * H3_RES8_HEX_KM2).toFixed(2)),
    territoryHexCount,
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

/** The structure whose perimeter bars this unit from building here; the landing corridor belongs to nobody. */
export function findForeignPerimeter(
  state: WorldState,
  agent: AgentUnit,
  h3Index: H3Index,
): StructureInstance | null {
  if (collectHexRing(state, state.landingCorridorH3, 1).includes(h3Index)) {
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
