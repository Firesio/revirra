/**
 * The moment a queued task reaches the head of the queue: physical preconditions are checked
 * again against the world as it is now, and only then are build materials consumed.
 */

import { DEFAULT_GUARD_PIPELINE, getToolMeta, runGuardPipeline } from "../guards/index";
import { deductBomMaterials } from "../guards/bom-and-power";
import { allocateId, emitEvent, markDirtyStructure } from "../helpers/state-utils";
import { plotNextLeg } from "./navigation";
import type {
  AgentUnit,
  BuildInput,
  CatalogueData,
  DomainEvent,
  QueuedTask,
  StructureDesignSpec,
  StructureInstance,
  WorldState,
} from "../types/index";

/** Starts `task`; returns false when it can no longer run and must leave the queue. */
export function startQueuedTask(
  state: WorldState,
  agent: AgentUnit,
  task: QueuedTask,
  catalogue: CatalogueData,
  events: DomainEvent[],
): boolean {
  const fault = runGuardPipeline(
    { state, agent, command: task.input, catalogue, meta: getToolMeta(task.input.tool) },
    DEFAULT_GUARD_PIPELINE,
  );
  if (fault !== null) {
    emitEvent(state, events, {
      type: "TASK_INTERRUPTED",
      agentId: agent.agentId,
      h3Index: agent.h3Index,
      summary: `[EVT #${task.taskId}] queued ${task.input.tool} not started: ${fault.message}`,
      data: { code: fault.code },
    });
    return false;
  }
  if (task.input.tool === "navigate" && !plotNextLeg(state, agent, task, task.input, catalogue)) {
    return false;
  }
  if (task.input.tool === "build") {
    task.targetStructureId = stageBuildStructure(state, agent, task.input, catalogue);
  }
  task.startedAtEpochMin = state.clock.epochMin;
  return true;
}

function stageBuildStructure(
  state: WorldState,
  agent: AgentUnit,
  input: BuildInput,
  catalogue: CatalogueData,
): string | undefined {
  const design = catalogue.designs[input.template];
  if (!design) return undefined;
  deductBomMaterials(state, agent, design.bom);
  const instance = newStructure(allocateId(state, "str"), agent, input, design);
  state.structures[instance.structureId] = instance;
  markDirtyStructure(state, instance.structureId);
  return instance.structureId;
}

function newStructure(
  structureId: string,
  agent: AgentUnit,
  input: BuildInput,
  design: StructureDesignSpec,
): StructureInstance {
  return {
    structureId,
    template: input.template,
    params: input.params ? { ...input.params } : {},
    ownerAgentId: agent.agentId,
    ownerNodeId: agent.nodeId,
    tier: 1,
    allowedNodes: [],
    ...(agent.gridTag ? { gridTag: agent.gridTag } : {}),
    h3Index: agent.h3Index,
    integrityPct: 100,
    status: "IN_PROGRESS",
    buildStagesTotal: design.buildStages,
    buildStagesDone: 0,
    buildProgressMin: 0,
    buildTotalMin: design.buildMinutes,
    materialCostPaid: { ...design.bom },
    locked: false,
    storedKwh: 0,
    storageInventory: {},
    settings: {},
    activeBurnFuel: null,
    seedBedSeeded: false,
    offshootProgressHours: 0,
  };
}
