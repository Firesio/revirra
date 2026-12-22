import { computeChassisStats } from "../helpers/chassis-math";
import {
  addMaterial,
  canNodeAccessStructure,
  clamp,
  emitEvent,
  getMaterialQty,
  markDirtyAgent,
  markDirtyCell,
  markDirtyStructure,
  pushWakeTrigger,
  removeMaterial,
} from "../helpers/state-utils";
import type {
  AgentUnit,
  CargoInput,
  CatalogueData,
  DomainEvent,
  ExtractInput,
  HexCell,
  QueuedTask,
  WorldState,
} from "../types/index";
import { ALL_MATERIALS } from "../types/index";

function isRouteBlocked(
  state: WorldState,
  agent: AgentUnit,
  dest: HexCell,
): boolean {
  const floodedFord =
    dest.fordableRuin && dest.fordFloodedUntilEpochMin > state.clock.epochMin;
  const obstructed =
    dest.occupiedByUnitId !== null && dest.occupiedByUnitId !== agent.agentId;
  return (dest.isWater && !dest.fordableRuin) || floodedFord || obstructed;
}

export function completeNavigate(
  state: WorldState,
  agent: AgentUnit,
  targetH3: string,
  events: DomainEvent[],
): void {
  const dest = state.cells[targetH3];
  if (!dest) {
    return;
  }
  if (isRouteBlocked(state, agent, dest)) {
    emitEvent(state, events, {
      type: "TASK_INTERRUPTED",
      agentId: agent.agentId,
      h3Index: agent.h3Index,
      summary: `${agent.callsign} halted before h3:${targetH3}: route blocked or flooded`,
    });
    pushWakeTrigger(agent, "W3_TASK_INTERRUPTED");
    return;
  }
  releaseOccupationCell(state, agent);
  const prevH3 = agent.h3Index;
  agent.h3Index = targetH3;
  if (dest.discoveredBy === null) {
    dest.discoveredBy = agent.agentId;
    dest.discoveredAtEpochMin = state.clock.epochMin;
    markDirtyCell(state, targetH3);
  }
  markDirtyAgent(state, agent.agentId);
  emitEvent(state, events, {
    type: "UNIT_MOVED",
    agentId: agent.agentId,
    h3Index: targetH3,
    summary: `${agent.callsign} arrived at h3:${targetH3} from h3:${prevH3}`,
  });
}

function releaseOccupationCell(state: WorldState, agent: AgentUnit): void {
  if (!agent.occupyingH3) {
    return;
  }
  const oldCell = state.cells[agent.occupyingH3];
  if (oldCell && oldCell.occupiedByUnitId === agent.agentId) {
    oldCell.occupiedByUnitId = null;
    markDirtyCell(state, oldCell.h3Index);
  }
  agent.occupyingH3 = null;
}

function harvestBiomassAsFuel(
  state: WorldState,
  agent: AgentUnit,
  cell: HexCell,
  targetKg: number,
): void {
  const harvest = Math.min(cell.revivalMetrics.biomass, targetKg / 100);
  cell.revivalMetrics.biomass = clamp(cell.revivalMetrics.biomass - harvest, 0, 1);
  addMaterial(agent.inventory, "carbon_slag", Number((harvest * 40).toFixed(2)));
  markDirtyCell(state, cell.h3Index);
  markDirtyAgent(state, agent.agentId);
}

export function completeExtract(
  state: WorldState,
  agent: AgentUnit,
  input: ExtractInput,
  catalogue: CatalogueData,
  events: DomainEvent[],
): void {
  const cell = state.cells[agent.h3Index];
  if (!cell) {
    return;
  }
  if (input.material === "biomass") {
    harvestBiomassAsFuel(state, agent, cell, input.targetKg);
    return;
  }
  const stats = computeChassisStats(agent, catalogue);
  const freeKg = Math.max(0, stats.cargoCapacityKg - stats.cargoMassKg);
  const density = catalogue.materials[input.material].densityKgPerUnit;
  const maxUnits = Math.floor(freeKg / Math.max(density, 0.1));
  const pulled = removeMaterial(cell.resources, input.material, Math.min(input.targetKg, maxUnits));
  addMaterial(agent.inventory, input.material, pulled);
  if (input.mode === "strip" && pulled > 0) {
    cell.revivalMetrics.soilHealth = clamp(cell.revivalMetrics.soilHealth - 0.18, 0, 1);
    cell.tailingsLoad = clamp(cell.tailingsLoad + 0.35, 0, 1);
    emitEvent(state, events, {
      type: "STRIP_MINED",
      agentId: agent.agentId,
      h3Index: cell.h3Index,
      summary: `${agent.callsign} strip-extracted ${pulled} ${input.material} (tailings dumped)`,
    });
  }
  markDirtyCell(state, cell.h3Index);
  markDirtyAgent(state, agent.agentId);
}

export function completeScavenge(
  state: WorldState,
  agent: AgentUnit,
  events: DomainEvent[],
): void {
  const cell = state.cells[agent.h3Index];
  if (!cell) {
    return;
  }
  let foundParts = 0;
  if (cell.poi && (cell.poi.precisionPartsCache ?? 0) > 0) {
    foundParts = 1;
    cell.poi.precisionPartsCache = (cell.poi.precisionPartsCache ?? 1) - 1;
    addMaterial(agent.inventory, "precision_parts", 1);
  }
  const silicon = removeMaterial(cell.resources, "silicon_waste", 15);
  const copper = removeMaterial(cell.resources, "copper", 8);
  addMaterial(agent.inventory, "silicon_waste", silicon);
  addMaterial(agent.inventory, "copper", copper);
  markDirtyCell(state, cell.h3Index);
  markDirtyAgent(state, agent.agentId);
  emitEvent(state, events, {
    type: "SCAVENGE_COMPLETED",
    agentId: agent.agentId,
    h3Index: cell.h3Index,
    summary: `${agent.callsign} scavenged precision_parts=${foundParts}, silicon_waste=${silicon}, copper=${copper}`,
  });
}

export function completeCargo(
  state: WorldState,
  agent: AgentUnit,
  input: CargoInput,
): void {
  const cell = state.cells[agent.h3Index];
  if (!cell) {
    return;
  }
  const depot = input.targetId ? state.structures[input.targetId] : undefined;
  const externalRecord =
    depot && depot.h3Index === agent.h3Index && canNodeAccessStructure(agent, depot)
      ? depot.storageInventory
      : cell.groundItems;
  const items = input.item === "all" ? [...ALL_MATERIALS] : [input.item];
  for (const mat of items) {
    const qty = input.qty ?? Number.MAX_SAFE_INTEGER;
    if (input.op === "drop" || input.op === "deposit") {
      const moved = removeMaterial(agent.inventory, mat, qty);
      addMaterial(externalRecord, mat, moved);
    } else {
      const avail = getMaterialQty(externalRecord, mat);
      const moved = removeMaterial(externalRecord, mat, Math.min(avail, qty));
      addMaterial(agent.inventory, mat, moved);
    }
  }
  markDirtyAgent(state, agent.agentId);
  if (depot) {
    markDirtyStructure(state, depot.structureId);
  } else {
    markDirtyCell(state, cell.h3Index);
  }
}

export function applyStandbyStart(
  state: WorldState,
  agent: AgentUnit,
  task: QueuedTask,
): void {
  if (task.input.tool !== "standby") {
    return;
  }
  const mode = task.input.mode ?? "normal";
  agent.standbyMode = mode;
  agent.standbyUntilEpochMin = state.clock.epochMin + task.remainingMin;
  if (mode === "sealed") {
    agent.lifecycleState = "SEALED_STANDBY";
  }
  markDirtyAgent(state, agent.agentId);
}
