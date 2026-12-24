import { formatLoad } from "../helpers/cargo-rack";
import { bringDown } from "../helpers/structure-end";
import { emitEvent, markDirtyStructure } from "../helpers/state-utils";
import { leaveTrace, toOwner } from "../helpers/traces";
import type { AgentUnit, CatalogueData, DomainEvent, QueuedTask, WorldState } from "../types/index";
import { done, undone, type TaskReport } from "./task-report";

export function advanceBuildTask(
  state: WorldState,
  agent: AgentUnit,
  task: QueuedTask,
  workMin: number,
  events: DomainEvent[],
): void {
  const s = task.targetStructureId ? state.structures[task.targetStructureId] : undefined;
  if (!s) {
    return;
  }
  const share = Math.min(1, workMin / Math.max(task.remainingMin, 0.001));
  s.buildProgressMin += (s.buildTotalMin - s.buildProgressMin) * share;
  const stageFraction = s.buildProgressMin / Math.max(s.buildTotalMin, 1);
  s.buildStagesDone = Math.min(
    s.buildStagesTotal,
    Math.floor(stageFraction * s.buildStagesTotal),
  );
  if (share >= 1) {
    s.buildProgressMin = s.buildTotalMin;
    s.buildStagesDone = s.buildStagesTotal;
    s.status = "OPERATIONAL";
    leaveTrace(state, agent, `built ${s.template} ${s.structureId}`);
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
  catalogue: CatalogueData,
  events: DomainEvent[],
): TaskReport {
  const s = state.structures[structureId];
  if (!s || s.h3Index !== agent.h3Index) {
    return undone("the structure is gone");
  }
  const seenBy = toOwner(state, agent, s);
  const recovered = bringDown(state, s, catalogue, events);
  leaveTrace(state, agent, `took apart ${s.template} ${structureId} of NODE:${s.ownerNodeId}`);
  emitEvent(state, events, {
    type: "STRUCTURE_DISMANTLED",
    agentId: agent.agentId,
    ...seenBy,
    structureId,
    h3Index: s.h3Index,
    summary: `${agent.callsign} dismantled ${s.template} (${structureId})`,
    data: { ownerAgentId: s.ownerAgentId },
  });
  if (s.ownerNodeId !== agent.nodeId && !seenBy.targetNodeId) {
    emitEvent(state, events, {
      type: "STRUCTURE_LOST",
      targetNodeId: s.ownerNodeId,
      structureId,
      h3Index: s.h3Index,
      summary: `${s.template} ${structureId} at h3:${s.h3Index} no longer answers. Nothing of yours was near enough to see why; traces on that cell may tell`,
    });
  }
  return done(`${s.template} ${structureId} taken apart, on the ground here: ${formatLoad(recovered) || "nothing"}`);
}
