/**
 * Work that takes time joins a queue. What is queued behind other work is judged against the place
 * where that work ends; everything is checked in full again at the moment it starts.
 */

import { noonElevationDeg } from "../helpers/sky";
import { allocateId, emitEvent, markDirtyAgent } from "../helpers/state-utils";
import type {
  AgentUnit,
  CatalogueData,
  Class2ToolInput,
  CommandExecutionResult,
  DiegeticFault,
  DomainEvent,
  FaultCode,
  H3Index,
  SubsystemId,
  WorldState,
} from "../types/index";
import { estimateTask } from "./estimates";
import type { EffortEstimate } from "./navigation";
import { fail, succeed } from "./results";
import { workChargeKwh } from "../helpers/cell-bus";
import { FORECAST_H } from "../helpers/charge-forecast";
import { PEER_GIFT_KWH, PEER_TRANSFER_EFFICIENCY, movesOff } from "../helpers/unit-power";
import { taskName } from "./task-partial";

const MAX_QUEUE_LENGTH = 5;
/** A sun that stays lower than this all day cannot keep a chassis alive. */
const POLAR_SUN_DEG = 8;
/** No amount of work queued before it can make such an order possible. */
const HOPELESS: ReadonlySet<FaultCode> = new Set(["LIFECYCLE_BLOCKED", "FAB_REJECTED", "INVALID_TARGET", "WATER_IMPENETRABLE", "CONFIRMATION_REQUIRED"]);

/** Where the chassis will stand once everything queued so far is done. */
export function plannedH3(agent: AgentUnit): H3Index {
  for (const { input } of [...agent.taskQueue].reverse()) {
    if (input.tool === "navigate" || input.tool === "lift") return input.targetH3;
    if (input.tool === "service" && input.action === "tow" && input.targetH3) return input.targetH3;
  }
  return agent.transit?.toH3 ?? agent.h3Index;
}

/** The chassis as it will stand when its queue is done. */
export function atEndOfQueue(agent: AgentUnit): AgentUnit {
  return agent.taskQueue.length === 0 ? agent : { ...agent, h3Index: plannedH3(agent) };
}

export function isHopeless(agent: AgentUnit, fault: DiegeticFault): boolean {
  return agent.taskQueue.length === 0 || HOPELESS.has(fault.code);
}

export function enqueueClass2Command(
  state: WorldState,
  agent: AgentUnit,
  input: Class2ToolInput,
  subsystem: SubsystemId,
  outlook: DiegeticFault | null,
  catalogue: CatalogueData,
  events: DomainEvent[],
): CommandExecutionResult {
  if (agent.taskQueue.length >= MAX_QUEUE_LENGTH) {
    return fail(input.tool, "CMD_REJECTED", `[CMD_REJECTED] the queue holds ${String(MAX_QUEUE_LENGTH)} tasks at most: wait for one to end, or abort one`);
  }
  const estimate = estimateTask(state, atEndOfQueue(agent), input, catalogue);
  const taskId = allocateId(state, "tsk");
  const place = agent.taskQueue.length === 0 ? "" : ` · number ${String(agent.taskQueue.length + 1)} in the queue, starts in about ${String(minutesQueued(agent))} min`;
  const summary = `[CMD_ACCEPTED #${taskId}] ${taskName(input)}${place} · est ${String(estimate.minutes)} min · est ${estimate.kwh.toFixed(2)} kWh${cautions(state, agent, input, estimate, outlook, catalogue)}`;
  agent.taskQueue.push({
    taskId,
    input,
    subsystem: resolveEffectiveSubsystem(input, subsystem),
    remainingMin: estimate.minutes,
    totalMin: estimate.minutes,
    estimatedKwh: estimate.kwh,
    spentKwh: 0,
    startedAtEpochMin: null,
  });
  markDirtyAgent(state, agent.agentId);
  emitEvent(state, events, { type: "TASK_ACCEPTED", agentId: agent.agentId, h3Index: agent.h3Index, summary });
  return succeed(input.tool, summary, taskId);
}

/** A hand-over ordered behind a long recharge waits as long as the recharge: the agent has to see that. */
function minutesQueued(agent: AgentUnit): number {
  return Math.ceil(agent.taskQueue.reduce((sum, t) => sum + t.remainingMin, 0));
}

function cautions(state: WorldState, agent: AgentUnit, input: Class2ToolInput, estimate: EffortEstimate, outlook: DiegeticFault | null, catalogue: CatalogueData): string {
  const queuedKwh = agent.taskQueue.reduce((sum, t) => sum + Math.max(0, t.estimatedKwh - t.spentKwh), 0);
  const wiredKwh = movesOff(input) || agent.taskQueue.length > 0 ? 0 : Math.min(estimate.kwh, workChargeKwh(state, agent, catalogue));
  const landing = input.tool === "lift" ? state.cells[input.targetH3] : undefined;
  const notes = [
    ...(wiredKwh > 0 ? [`${wiredKwh.toFixed(2)} kWh of it can come over the wire here`] : []),
    ...(estimate.kwh - wiredKwh + queuedKwh > agent.chassis.batteryKwh ? [`WARNING: ${queuedKwh > 0 ? "with the queue before it " : ""}more than the ${agent.chassis.batteryKwh.toFixed(1)} kWh on board`] : []),
    ...(input.tool === "service" && input.action === "recharge" && input.targetId !== "self" ? [describeGift(agent, Math.min(input.kwh ?? PEER_GIFT_KWH, PEER_GIFT_KWH))] : []),
    ...(input.tool === "service" && input.action === "recharge" && estimate.minutes >= FORECAST_H * 60 ? ["the battery is not full by then with what this bus gives"] : []),
    ...(landing && noonElevationDeg(state.clock.epochMin, landing.lat) < POLAR_SUN_DEG ? ["WARNING: the sun hardly rises there at this time of year, so the solar skin gives next to nothing"] : []),
    ...(outlook ? [`NOTE: as things stand now it could not start: ${outlook.message.replace(/^\[[A-Z_]+\] /, "")}`] : []),
  ];
  return notes.map((note) => ` · ${note}`).join("");
}

/** What a gift leaves behind is said before it is given: how much to give is the giver's to decide. */
function describeGift(agent: AgentUnit, kwh: number): string {
  const takesKwh = kwh / PEER_TRANSFER_EFFICIENCY;
  const left = agent.chassis.batteryKwh - takesKwh;
  const outcome = left > 0 ? `${left.toFixed(1)} of ${agent.chassis.batteryKwh.toFixed(1)} kWh stay here` : `this battery holds ${agent.chassis.batteryKwh.toFixed(1)} and would be empty: this chassis shuts down at 0`;
  return `brings it up to ${String(kwh)} kWh; if the cell bus is empty that takes ${takesKwh.toFixed(1)} kWh from this battery, ${outcome}`;
}

function resolveEffectiveSubsystem(input: Class2ToolInput, fallback: SubsystemId): SubsystemId {
  if (input.tool === "engage" && input.verb === "jam") {
    return "radio";
  }
  if (input.tool === "engage" && input.verb === "occupy") {
    return "drive";
  }
  return input.tool === "service" && input.action === "tow" ? "drive" : fallback;
}
