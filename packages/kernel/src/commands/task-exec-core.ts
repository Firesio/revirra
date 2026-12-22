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
  StructureInstance,
  WorldState,
} from "../types/index";
import { ALL_MATERIALS } from "../types/index";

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
  events: DomainEvent[],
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
  const manifest: string[] = [];
  for (const mat of items) {
    const qty = input.qty ?? Number.MAX_SAFE_INTEGER;
    if (input.op === "drop" || input.op === "deposit") {
      const moved = removeMaterial(agent.inventory, mat, qty);
      addMaterial(externalRecord, mat, moved);
      if (moved > 0) manifest.push(`${moved} ${mat}`);
    } else {
      const avail = getMaterialQty(externalRecord, mat);
      const moved = removeMaterial(externalRecord, mat, Math.min(avail, qty));
      addMaterial(agent.inventory, mat, moved);
      if (moved > 0) manifest.push(`${moved} ${mat}`);
    }
  }
  reportCargoMove(state, agent, input, depot, manifest, events);
  markDirtyAgent(state, agent.agentId);
  if (depot) {
    markDirtyStructure(state, depot.structureId);
  } else {
    markDirtyCell(state, cell.h3Index);
  }
}

function reportCargoMove(
  state: WorldState,
  agent: AgentUnit,
  input: CargoInput,
  depot: StructureInstance | undefined,
  manifest: readonly string[],
  events: DomainEvent[],
): void {
  const foreignOwner = depot && depot.ownerNodeId !== agent.nodeId ? depot.ownerNodeId : undefined;
  emitEvent(state, events, {
    type: "CARGO_MOVED",
    agentId: agent.agentId,
    ...(foreignOwner ? { targetNodeId: foreignOwner } : {}),
    ...(depot ? { structureId: depot.structureId } : {}),
    h3Index: agent.h3Index,
    summary: `${agent.callsign} ${input.op} @ ${depot?.structureId ?? "open ground"}: ${manifest.join(", ") || "nothing moved"}`,
  });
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
