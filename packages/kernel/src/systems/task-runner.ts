/** Runs the task at the head of a queue: start, work, wear, and what came of it. */

import {
  CHARGE_CYCLE_MIN,
  advanceBuildTask,
  completeCargo,
  completeDismantle,
  completeEngage,
  completeEscrow,
  completeExtract,
  completeGive,
  completeInscribe,
  completeMovePlate,
  completeScavenge,
  completeService,
  done,
  failTask,
  finishLeg,
  launchLift,
  runChargeCycle,
  settlePartialWork,
  startQueuedTask,
  taskName,
  undone,
  type TaskReport,
} from "../commands/index";
import { isEscrowOp } from "../guards/index";
import { computeChassisStats } from "../helpers/chassis-math";
import { clamp, emitEvent } from "../helpers/state-utils";
import { describeProcess } from "../helpers/structure-report";
import { endStandby } from "../helpers/unit-power";
import { nextChance } from "../prng";
import type { AgentUnit, CatalogueData, DomainEvent, QueuedTask, WorldState } from "../types/index";

/** Roughly a thousand working steps from new to needing a service. */
const WEAR_PER_STEP = 0.0015;
const WORN_BELOW = 0.35;

export function advanceActiveTask(state: WorldState, agent: AgentUnit, stepMin: number, catalogue: CatalogueData, events: DomainEvent[]): void {
  const task = agent.taskQueue[0];
  if (!task) {
    return;
  }
  if (task.startedAtEpochMin === null) {
    if (isRouteUnread(state, task)) return;
    const fault = startQueuedTask(state, agent, task, catalogue);
    if (fault) {
      failTask(state, agent, task, fault.message, events, fault.code);
      return;
    }
  }
  const workMin = Math.min(stepMin, task.remainingMin);
  const stepKwh = (task.estimatedKwh / Math.max(task.totalMin, 1)) * workMin;
  agent.chassis.batteryKwh = Math.max(0, agent.chassis.batteryKwh - stepKwh);
  task.spentKwh += stepKwh;
  if (task.input.tool === "build") {
    advanceBuildTask(state, agent, task, workMin, events);
  }
  task.remainingMin = Math.max(0, task.remainingMin - workMin);
  if (rollSubsystemWearAndFault(state, agent, task, catalogue)) {
    const kept = settlePartialWork(state, agent, task, catalogue);
    failTask(state, agent, task, `stopped by a worn ${task.subsystem} subsystem, service(self, repair) mends it${kept ? `; ${kept}` : ""}`, events);
    return;
  }
  if (task.remainingMin <= 0) {
    settleFinishedWork(state, agent, task, catalogue, events);
  }
}

/** A drive ordered by the firmware waits until the maps of the ground on the way are at hand. */
function isRouteUnread(state: WorldState, { input }: QueuedTask): boolean {
  return input.tool === "navigate" && state.cells[input.targetH3] === undefined;
}

function rollSubsystemWearAndFault(state: WorldState, agent: AgentUnit, task: QueuedTask, catalogue: CatalogueData): boolean {
  const isRest = task.input.tool === "standby" || (task.input.tool === "service" && task.input.action === "recharge");
  if (isRest) {
    return false;
  }
  const wearMult = task.subsystem === "manipulator" ? computeChassisStats(agent, catalogue).extractWearMult : 1.0;
  const health = clamp(agent.chassis.subsystems[task.subsystem] - WEAR_PER_STEP * wearMult, 0, 1);
  agent.chassis.subsystems[task.subsystem] = health;
  if (health >= WORN_BELOW) {
    return false;
  }
  const roll = nextChance(state.rngState, (WORN_BELOW - health) * 0.25);
  state.rngState = roll.nextState;
  return roll.value;
}

/** A null report means the work goes on: the next leg of a drive, or another cycle on the bus. */
function settleFinishedWork(state: WorldState, agent: AgentUnit, task: QueuedTask, catalogue: CatalogueData, events: DomainEvent[]): void {
  const report = completeTask(state, agent, task, catalogue, events);
  if (report === null) {
    return;
  }
  if (!report.ok) {
    failTask(state, agent, task, report.detail, events);
    return;
  }
  agent.taskQueue = agent.taskQueue.filter((t) => t !== task);
  emitEvent(state, events, {
    type: "TASK_COMPLETED",
    agentId: agent.agentId,
    h3Index: agent.h3Index,
    summary: `[CMD_DONE #${task.taskId}] ${taskName(task.input)}: ${report.detail}`,
  });
}

function completeTask(state: WorldState, agent: AgentUnit, task: QueuedTask, catalogue: CatalogueData, events: DomainEvent[]): TaskReport | null {
  const { input } = task;
  switch (input.tool) {
    case "navigate":
      return finishLeg(state, agent, task, input, catalogue, events);
    case "lift":
      return launchLift(state, agent, input, events);
    case "extract":
      return completeExtract(state, agent, input, catalogue, events);
    case "scavenge":
      return completeScavenge(state, agent, catalogue, events);
    case "cargo":
      return isEscrowOp(input.op) ? completeEscrow(state, agent, input, catalogue, events) : completeCargo(state, agent, input, catalogue, events);
    case "dismantle":
      return completeDismantle(state, agent, input.structureId, events);
    case "service":
      return input.action === "recharge" ? continueCharging(state, agent, task, catalogue, events) : completeService(state, agent, input, catalogue, events);
    case "give":
      return completeGive(state, agent, input, catalogue, events);
    case "engage":
      return completeEngage(state, agent, input, catalogue, events);
    case "standby":
      endStandby(agent);
      return done("the wait is over");
    case "inscribe":
      return completeInscribe(state, agent, input, events);
    case "move_plate":
      return completeMovePlate(state, agent, input, events);
    case "build":
      return reportBuild(state, task, catalogue);
  }
}

function continueCharging(state: WorldState, agent: AgentUnit, task: QueuedTask, catalogue: CatalogueData, events: DomainEvent[]): TaskReport | null {
  const report = task.input.tool === "service" ? runChargeCycle(state, agent, task, task.input, catalogue, events) : null;
  if (report === null) {
    task.remainingMin = CHARGE_CYCLE_MIN;
  }
  return report;
}

function reportBuild(state: WorldState, task: QueuedTask, catalogue: CatalogueData): TaskReport {
  const s = task.targetStructureId ? state.structures[task.targetStructureId] : undefined;
  if (!s) {
    return undone("the building site is gone");
  }
  const process = describeProcess(state, s, catalogue);
  return done(`${s.template} ${s.structureId} is in service${process ? `. ${process}` : ""}`);
}
