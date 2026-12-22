/**
 * The moment a queued task reaches the head of the queue: physical preconditions are checked
 * again against the world as it is now, and only then are build materials consumed.
 */

import { DEFAULT_GUARD_PIPELINE, getToolMeta, runGuardPipeline } from "../guards/index";
import { deductBomMaterials, findUnfinished } from "../guards/bom-and-power";
import { allocateId, markDirtyStructure } from "../helpers/state-utils";
import { beginStandby } from "../helpers/unit-power";
import { estimateTask } from "./estimates";
import { plotNextLeg } from "./navigation";
import { CHARGE_CYCLE_MIN } from "./task-exec-charge";
import { diggableKg } from "./task-exec-extract";
import type {
  AgentUnit,
  BuildInput,
  CatalogueData,
  DiegeticFault,
  QueuedTask,
  StructureDesignSpec,
  StructureInstance,
  WorldState,
} from "../types/index";

/** Starts `task`, or says why it can no longer run. */
export function startQueuedTask(state: WorldState, agent: AgentUnit, task: QueuedTask, catalogue: CatalogueData): DiegeticFault | null {
  const { input } = task;
  const fault = runGuardPipeline({ state, agent, command: input, catalogue, meta: getToolMeta(input.tool) }, DEFAULT_GUARD_PIPELINE);
  if (fault !== null) {
    return fault;
  }
  const effort = estimateTask(state, agent, input, catalogue);
  task.totalMin = effort.minutes;
  task.remainingMin = effort.minutes;
  task.estimatedKwh = effort.kwh;
  prepareWork(state, agent, task, catalogue);
  task.startedAtEpochMin = state.clock.epochMin;
  return null;
}

function prepareWork(state: WorldState, agent: AgentUnit, task: QueuedTask, catalogue: CatalogueData): void {
  const { input } = task;
  if (input.tool === "navigate") {
    plotNextLeg(state, agent, task, input, catalogue);
  } else if (input.tool === "build") {
    task.targetStructureId = findUnfinished(state, agent, input.template)?.structureId ?? stageBuildStructure(state, agent, input, catalogue);
  } else if (input.tool === "extract") {
    task.workKg = diggableKg(state, agent, input, catalogue);
  } else if (input.tool === "service" && input.action === "recharge") {
    task.totalMin = CHARGE_CYCLE_MIN;
    task.remainingMin = CHARGE_CYCLE_MIN;
  } else if (input.tool === "standby") {
    beginStandby(state, agent, input.mode ?? "normal", task.remainingMin);
  }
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
    activeBurnFuel: null,
    seedBedSeeded: false,
    offshootProgressHours: 0,
  };
}
