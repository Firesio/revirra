import { dropPlatesToGround } from "../helpers/plate-store";
import {
  addMaterial,
  emitEvent,
  markDirtyCell,
  markDirtyStructure,
  mergeMaterialRecords,
} from "../helpers/state-utils";
import type { AgentUnit, DomainEvent, QueuedTask, WorldState } from "../types/index";
import { ALL_MATERIALS } from "../types/index";

export function advanceBuildTask(
  state: WorldState,
  agent: AgentUnit,
  task: QueuedTask,
  stepMin: number,
  events: DomainEvent[],
): void {
  const s = task.targetStructureId ? state.structures[task.targetStructureId] : undefined;
  if (!s) {
    return;
  }
  s.buildProgressMin = Math.min(s.buildTotalMin, s.buildProgressMin + stepMin);
  const stageFraction = s.buildProgressMin / Math.max(s.buildTotalMin, 1);
  s.buildStagesDone = Math.min(
    s.buildStagesTotal,
    Math.floor(stageFraction * s.buildStagesTotal),
  );
  if (task.remainingMin <= 0) {
    s.buildStagesDone = s.buildStagesTotal;
    s.status = "OPERATIONAL";
    emitEvent(state, events, {
      type: "STRUCTURE_COMMISSIONED",
      agentId: agent.agentId,
      structureId: s.structureId,
      h3Index: s.h3Index,
      summary: `${agent.callsign} commissioned ${s.template} (${s.structureId})`,
    });
  }
  markDirtyStructure(state, s.structureId);
}

export function completeDismantle(
  state: WorldState,
  agent: AgentUnit,
  structureId: string,
  events: DomainEvent[],
): void {
  const s = state.structures[structureId];
  const cell = state.cells[agent.h3Index];
  if (!s || !cell || s.ownerAgentId !== agent.agentId) {
    return;
  }
  for (const offer of s.escrowOffers ?? []) {
    addMaterial(cell.groundItems, offer.offerItem, offer.offerQty);
  }
  for (const mat of ALL_MATERIALS) {
    const paid = s.materialCostPaid[mat] ?? 0;
    if (paid > 0) {
      addMaterial(cell.groundItems, mat, Math.floor(paid * 0.65));
    }
  }
  mergeMaterialRecords(cell.groundItems, s.storageInventory);
  dropPlatesToGround(state, { kind: "structure", structureId }, cell.h3Index);
  delete state.structures[structureId];
  markDirtyCell(state, cell.h3Index);
  emitEvent(state, events, {
    type: "STRUCTURE_DISMANTLED",
    agentId: agent.agentId,
    structureId,
    h3Index: cell.h3Index,
    summary: `${agent.callsign} dismantled ${s.template} (${structureId})`,
  });
}
