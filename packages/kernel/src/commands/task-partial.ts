/** Work that ends early: the part already dug stays aboard, a shell stays on the ground, and the plan behind it is dropped. */

import { emitEvent, markDirtyAgent } from "../helpers/state-utils";
import type { AgentUnit, CatalogueData, Class2ToolInput, DomainEvent, QueuedTask, WorldState } from "../types/index";
import { digDeposit } from "./task-exec-extract";

/** Returns what remains in a few words, or an empty string. */
export function settlePartialWork(state: WorldState, agent: AgentUnit, task: QueuedTask, catalogue: CatalogueData): string {
  if (task.startedAtEpochMin === null) {
    return "";
  }
  const { input } = task;
  if (input.tool === "extract" && input.material !== "biomass") {
    const share = 1 - task.remainingMin / Math.max(1, task.totalMin);
    const targetKg = Math.floor((task.workKg ?? input.targetKg) * share);
    return targetKg > 0 ? digDeposit(state, agent, { ...input, material: input.material, targetKg }, catalogue).detail : "";
  }
  if (task.chargedKwh) return `+${task.chargedKwh.toFixed(1)} kWh so far`;
  const shell = task.targetStructureId ? state.structures[task.targetStructureId] : undefined;
  return input.tool === "build" && shell
    ? `${shell.structureId} stands unfinished (${String(Math.round((shell.buildProgressMin / Math.max(1, shell.buildTotalMin)) * 100))}%): order build ${shell.template} here to go on, or dismantle it`
    : "";
}

/** Firmware carries on with its own rule; an order whose groundwork failed does not. */
export function failTask(state: WorldState, agent: AgentUnit, task: QueuedTask, reason: string, events: DomainEvent[], code = "TASK_FAILED"): void {
  const behind = agent.taskQueue.filter((t) => t !== task);
  const dropped = behind.filter((t) => !t.taskId.startsWith("so_"));
  agent.taskQueue = behind.filter((t) => !dropped.includes(t));
  markDirtyAgent(state, agent.agentId);
  emitEvent(state, events, {
    type: "TASK_INTERRUPTED",
    agentId: agent.agentId,
    h3Index: agent.h3Index,
    summary: `[CMD_FAILED #${task.taskId}] ${taskName(task.input)}: ${reason.replace(/^\[[A-Z_]+\] /, "")}${describeQueue(" · dropped with it: ", dropped)}`,
    data: { code },
  });
}

/** What the work is called in every report. */
export function taskName(input: Class2ToolInput): string {
  if (input.tool === "service") return input.action;
  return input.tool === "move_plate" ? `${input.op} plate` : input.tool;
}

export function describeQueue(lead: string, tasks: readonly QueuedTask[]): string {
  return tasks.length === 0 ? "" : `${lead}${tasks.map((t) => `#${t.taskId} ${taskName(t.input)}`).join(", ")}`;
}
