import { deductBomMaterials } from "../guards/bom-and-power";
import { computeChassisStats } from "../helpers/chassis-math";
import { haversineKm } from "../helpers/hex-math";
import {
  allocateId,
  emitEvent,
  markDirtyAgent,
  markDirtyStructure,
} from "../helpers/state-utils";
import { fail, succeed } from "./results";
import type {
  AgentUnit,
  CatalogueData,
  Class2ToolInput,
  CommandExecutionResult,
  DomainEvent,
  QueuedTask,
  StructureInstance,
  SubsystemId,
  WorldState,
} from "../types/index";

const MAX_QUEUE_LENGTH = 5;

export function enqueueClass2Command(
  state: WorldState,
  agent: AgentUnit,
  input: Class2ToolInput,
  subsystem: SubsystemId,
  catalogue: CatalogueData,
  events: DomainEvent[],
  replaceUnstarted: boolean,
): CommandExecutionResult {
  const preCheck = preValidateClass2(state, agent, input);
  if (preCheck) {
    return preCheck;
  }
  if (replaceUnstarted) {
    dropUnstartedTasks(agent);
  }
  if (agent.taskQueue.length >= MAX_QUEUE_LENGTH) {
    return fail(input.tool, "CMD_REJECTED", "[CMD_REJECTED] task queue saturated (max 5 steps)");
  }
  const estimate = estimateTaskDurationAndEnergy(state, agent, input, catalogue);
  const taskId = allocateId(state, "tsk");
  const targetStructureId =
    input.tool === "build"
      ? stageBuildStructure(state, agent, input.template, input.params, catalogue)
      : undefined;
  const summary = `[CMD_ACCEPTED #${taskId}] ${input.tool} · est ${estimate.minutes} min · est ${estimate.kwh.toFixed(2)} kWh`;
  const subsystemId = resolveEffectiveSubsystem(input, subsystem);
  agent.taskQueue.push(buildTask(taskId, input, subsystemId, estimate, targetStructureId));
  markDirtyAgent(state, agent.agentId);
  emitEvent(state, events, {
    type: "TASK_ACCEPTED",
    agentId: agent.agentId,
    h3Index: agent.h3Index,
    structureId: targetStructureId,
    summary,
  });
  return succeed(input.tool, summary, taskId);
}

function buildTask(
  taskId: string,
  input: Class2ToolInput,
  subsystem: SubsystemId,
  estimate: { minutes: number; kwh: number },
  targetStructureId: string | undefined,
): QueuedTask {
  return {
    taskId,
    input,
    subsystem,
    remainingMin: estimate.minutes,
    totalMin: estimate.minutes,
    estimatedKwh: estimate.kwh,
    spentKwh: 0,
    startedAtEpochMin: null,
    targetStructureId,
  };
}

function dropUnstartedTasks(agent: AgentUnit): void {
  const running = agent.taskQueue[0];
  agent.taskQueue =
    running && running.startedAtEpochMin !== null ? [running] : [];
}

function preValidateClass2(
  state: WorldState,
  agent: AgentUnit,
  input: Class2ToolInput,
): CommandExecutionResult | null {
  if (
    input.tool === "engage" &&
    input.verb === "salvage" &&
    (input.targetId === "vault_cryo_core" || input.targetId === "bio_vault")
  ) {
    const cell = state.cells[agent.h3Index];
    const poi = cell?.poi;
    if (!poi || poi.type !== "bio_vault" || !poi.intactCryoCore) {
      return {
        tool: "engage",
        ok: false,
        fault: {
          code: "INVALID_TARGET",
          message: "[CMD_REJECTED] no intact Bio-Vault cryo-bus at current coordinates",
        },
      };
    }
    if (!input.confirmIrreversible) {
      return {
        tool: "engage",
        ok: false,
        fault: {
          code: "CONFIRMATION_REQUIRED",
          message: `[CONFIRMATION_REQUIRED] Bio-Vault cryo-bus yields ~4.5 kWh immediate power, copper and precision_parts, but permanently terminates all ${poi.bioSamplesRemaining ?? 0} remaining bio_sample capsules and leaves forensic trace. Re-submit with confirmIrreversible=true.`,
        },
      };
    }
  }
  return null;
}

function resolveEffectiveSubsystem(
  input: Class2ToolInput,
  fallback: SubsystemId,
): SubsystemId {
  if (input.tool === "engage" && input.verb === "jam") {
    return "radio";
  }
  if (input.tool === "engage" && input.verb === "occupy") {
    return "drive";
  }
  if (input.tool === "service" && input.action === "tow") {
    return "drive";
  }
  return fallback;
}

function estimateTaskDurationAndEnergy(
  state: WorldState,
  agent: AgentUnit,
  input: Class2ToolInput,
  catalogue: CatalogueData,
): { minutes: number; kwh: number } {
  const stats = computeChassisStats(agent, catalogue);
  switch (input.tool) {
    case "navigate":
      return estimateNavigate(state, agent, input.targetH3, stats);
    case "extract":
      return estimateExtract(input.targetKg, input.mode ?? "selective", stats);
    case "build": {
      const design = catalogue.designs[input.template];
      const baseMin = design ? design.buildMinutes : 30;
      const minutes = Math.max(6, Math.round((baseMin * 0.45) / stats.buildSpeedMult));
      return { minutes, kwh: Number(((minutes / 60) * 1.1).toFixed(3)) };
    }
    case "standby":
      return { minutes: Math.max(3, input.durationMin ?? 60), kwh: 0.005 };
    case "give":
    case "cargo":
      return { minutes: 6, kwh: 0.08 };
    case "scavenge":
      return { minutes: Math.max(6, Math.round(12 / stats.extractSpeedMult)), kwh: 0.3 };
    case "dismantle":
      return { minutes: 15, kwh: 0.35 };
    case "service":
      return estimateService(state, agent, input, stats);
    case "engage":
      return { minutes: input.verb === "lock" ? 3 : 15, kwh: input.verb === "jam" ? 0.55 : 0.3 };
  }
}

function estimateService(
  state: WorldState,
  agent: AgentUnit,
  input: Extract<Class2ToolInput, { tool: "service" }>,
  stats: ReturnType<typeof computeChassisStats>,
): { minutes: number; kwh: number } {
  if (input.action === "tow" && input.targetH3) {
    const base = estimateNavigate(state, agent, input.targetH3, stats);
    return {
      minutes: Math.max(6, Math.round(base.minutes * 1.4)),
      kwh: Number((base.kwh * 1.4).toFixed(3)),
    };
  }
  if (input.action === "upgrade") {
    return { minutes: 18, kwh: 0.5 };
  }
  return { minutes: input.action === "retrofit" ? 15 : 9, kwh: input.action === "recharge" ? 0 : 0.2 };
}

function estimateNavigate(
  state: WorldState,
  agent: AgentUnit,
  targetH3: string,
  stats: ReturnType<typeof computeChassisStats>,
): { minutes: number; kwh: number } {
  const from = state.cells[agent.h3Index];
  const to = state.cells[targetH3];
  const distKm = from && to ? Math.max(0.8, haversineKm(from.lat, from.lon, to.lat, to.lon)) : 0.8;
  const slope = from && to ? Math.max(0, (to.elevationM - from.elevationM) / 100) : 0;
  const speedKmPerMin = (stats.driveSpeedMs * 4.5 * 60) / 1000;
  const minutes = Math.min(21, Math.max(6, Math.round((distKm / Math.max(speedKmPerMin, 0.01)) * (1 + slope * 0.25))));
  const kwh = Number(Math.max(0.2, distKm * 0.12 * (1 + slope * 0.3)).toFixed(3));
  return { minutes, kwh };
}

function estimateExtract(
  targetKg: number,
  mode: "selective" | "strip",
  stats: ReturnType<typeof computeChassisStats>,
): { minutes: number; kwh: number } {
  const stripSpeed = mode === "strip" ? 2.0 : 1.0;
  const stripBattery = mode === "strip" ? 0.7 : 1.0;
  const kg = Math.max(1, targetKg);
  const minutes = Math.max(6, Math.round((kg * 0.25) / (stats.extractSpeedMult * stripSpeed)));
  const kwh = Number(((kg * 0.018 * stripBattery) / stats.extractSpeedMult).toFixed(3));
  return { minutes, kwh };
}

function stageBuildStructure(
  state: WorldState,
  agent: AgentUnit,
  template: string,
  params: Readonly<Record<string, string | number | boolean>> | undefined,
  catalogue: CatalogueData,
): string {
  const design = catalogue.designs[template];
  const structureId = allocateId(state, "str");
  if (!design) return structureId;
  deductBomMaterials(state, agent, design.bom);
  const instance: StructureInstance = {
    structureId,
    template,
    params: params ? { ...params } : {},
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
  state.structures[structureId] = instance;
  markDirtyStructure(state, structureId);
  return structureId;
}
