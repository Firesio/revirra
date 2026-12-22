/** Stops running or queued work. A sealed chassis opens as soon as its wait is called off. */

import { emitEvent, markDirtyAgent } from "../helpers/state-utils";
import { endStandby } from "../helpers/unit-power";
import type { AbortInput, AgentUnit, CatalogueData, CommandExecutionResult, DomainEvent, QueuedTask, WorldState } from "../types/index";
import { releaseOccupation } from "./navigation";
import { fail, succeed } from "./results";
import { settlePartialWork, taskName } from "./task-partial";

export function handleAbort(state: WorldState, agent: AgentUnit, input: AbortInput, catalogue: CatalogueData, events: DomainEvent[]): CommandExecutionResult {
  const stopped = agent.taskQueue.filter((t) => input.taskId === "all" || t.taskId === input.taskId);
  const isSealed = agent.lifecycleState === "SEALED_STANDBY";
  const isHolding = input.taskId === "all" && (isSealed || agent.occupyingH3 !== null);
  if (stopped.length === 0 && !isHolding) {
    const known = agent.taskQueue.map((t) => `${t.taskId} ${taskName(t.input)}`).join(", ");
    return fail("abort", "INVALID_TARGET", `[CMD_REJECTED] nothing to abort under that id. ${known ? `In the queue: ${known}` : "The queue is empty"}`);
  }
  agent.taskQueue = agent.taskQueue.filter((t) => !stopped.includes(t));
  markDirtyAgent(state, agent.agentId);
  const outcomes = stopped.map((task) => stopTask(state, agent, task, catalogue, events));
  if (input.taskId === "all" && agent.occupyingH3) {
    releaseOccupation(state, agent);
    outcomes.push("this cell is no longer held");
  }
  if (stopped.some((t) => t.input.tool === "standby") || agent.taskQueue.length === 0) endStandby(agent);
  if (isSealed && agent.lifecycleState === "ACTIVE") outcomes.push("chassis open again");
  return succeed("abort", `[CMD_DONE] ${outcomes.join("; ")}`, stopped[0]?.taskId);
}

function stopTask(state: WorldState, agent: AgentUnit, task: QueuedTask, catalogue: CatalogueData, events: DomainEvent[]): string {
  const spent = task.spentKwh.toFixed(2);
  const kept = settlePartialWork(state, agent, task, catalogue);
  emitEvent(state, events, {
    type: "TASK_ABORTED",
    agentId: agent.agentId,
    h3Index: agent.h3Index,
    summary: `${agent.callsign} aborted ${taskName(task.input)} (#${task.taskId}) after ${spent} kWh`,
    data: { taskId: task.taskId },
  });
  if (task.startedAtEpochMin === null) return `#${task.taskId} ${taskName(task.input)} taken off the queue`;
  return `#${task.taskId} ${taskName(task.input)} stopped${kept ? `, ${kept}` : ""}, ${spent} kWh used`;
}
