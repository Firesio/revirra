/**
 * Overland driving. One order covers the whole journey; the chassis moves cell by cell and
 * plots the rest again at every waypoint, so a flooded ford or a blocked pass is driven around.
 */

import { computeChassisStats, type EffectiveChassisStats } from "../helpers/chassis-math";
import { findHexPath, haversineKm } from "../helpers/hex-math";
import { emitEvent, markDirtyAgent, markDirtyCell } from "../helpers/state-utils";
import type {
  AgentUnit,
  CatalogueData,
  DomainEvent,
  H3Index,
  NavigateInput,
  QueuedTask,
  WorldState,
} from "../types/index";
import { minutesToCharge } from "./task-exec-charge";
import { done, undone, type TaskReport } from "./task-report";

export interface EffortEstimate {
  readonly minutes: number;
  readonly kwh: number;
}

/** Centre to centre, for a cell that is not loaded. */
const NOMINAL_CELL_KM = 2.4;

export function estimateLeg(
  state: WorldState,
  fromH3: H3Index,
  toH3: H3Index,
  stats: EffectiveChassisStats,
): EffortEstimate {
  const from = state.cells[fromH3];
  const to = state.cells[toH3];
  const distKm = from && to ? haversineKm(from.lat, from.lon, to.lat, to.lon) : NOMINAL_CELL_KM;
  const slope = from && to ? Math.max(0, (to.elevationM - from.elevationM) / 100) : 0;
  const speedKmPerMin = (stats.driveSpeedMs * 60) / 1000;
  const flatMinutes = distKm / Math.max(speedKmPerMin, 0.01);
  return {
    minutes: Math.max(3, Math.round(flatMinutes * (1 + slope * 0.25))),
    kwh: Number(((stats.drivePowerKw * flatMinutes) / 60 * (1 + slope * 0.3)).toFixed(3)),
  };
}

export function estimateJourney(
  state: WorldState,
  fromH3: H3Index,
  path: readonly H3Index[],
  stats: EffectiveChassisStats,
): EffortEstimate {
  let minutes = 0;
  let kwh = 0;
  let at = fromH3;
  for (const next of path) {
    const leg = estimateLeg(state, at, next, stats);
    minutes += leg.minutes;
    kwh += leg.kwh;
    at = next;
  }
  return { minutes, kwh: Number(kwh.toFixed(3)) };
}

/** Surface minutes until the running task ends: the whole drive, not just the leg under way. */
export function minutesToFinish(state: WorldState, agent: AgentUnit, catalogue: CatalogueData): number | null {
  const [task] = agent.taskQueue;
  if (!task) return null;
  if (task.input.tool === "service" && task.input.action === "recharge" && task.input.targetId === "self") return minutesToCharge(state, agent, catalogue);
  if (task.input.tool !== "navigate" || !task.legH3) return Math.ceil(task.remainingMin);
  const onward = findHexPath(state, task.legH3, task.input.targetH3, agent.agentId);
  return Math.ceil(task.remainingMin + estimateJourney(state, task.legH3, onward, computeChassisStats(agent, catalogue)).minutes);
}

/** Points `task` at the next cell of its journey; false when no drivable way is left. */
export function plotNextLeg(
  state: WorldState,
  agent: AgentUnit,
  task: QueuedTask,
  input: NavigateInput,
  catalogue: CatalogueData,
): boolean {
  const nextH3 = findHexPath(state, agent.h3Index, input.targetH3, agent.agentId)[0];
  if (!nextH3) {
    return false;
  }
  const leg = estimateLeg(state, agent.h3Index, nextH3, computeChassisStats(agent, catalogue));
  task.legH3 = nextH3;
  task.totalMin = leg.minutes;
  task.remainingMin = leg.minutes;
  task.estimatedKwh = leg.kwh;
  return true;
}

/** Ends the current leg; null while the drive goes on. */
export function finishLeg(
  state: WorldState,
  agent: AgentUnit,
  task: QueuedTask,
  input: NavigateInput,
  catalogue: CatalogueData,
  events: DomainEvent[],
): TaskReport | null {
  const dest = task.legH3 ? state.cells[task.legH3] : undefined;
  if (dest && findHexPath(state, agent.h3Index, dest.h3Index, agent.agentId).length === 1) {
    enterCell(state, agent, dest.h3Index, events);
  }
  if (agent.h3Index === input.targetH3) {
    return done(`arrived at h3:${agent.h3Index}`);
  }
  return plotNextLeg(state, agent, task, input, catalogue)
    ? null
    : undone(`halted at h3:${agent.h3Index}, no drivable way on to h3:${input.targetH3} (flooded or obstructed)`);
}

function enterCell(state: WorldState, agent: AgentUnit, h3Index: H3Index, events: DomainEvent[]): void {
  releaseOccupation(state, agent);
  const previous = agent.h3Index;
  agent.h3Index = h3Index;
  markDirtyAgent(state, agent.agentId);
  emitEvent(state, events, {
    type: "UNIT_MOVED",
    agentId: agent.agentId,
    h3Index,
    summary: `${agent.callsign} arrived at h3:${h3Index} from h3:${previous}`,
  });
}

export function releaseOccupation(state: WorldState, agent: AgentUnit): void {
  if (!agent.occupyingH3) {
    return;
  }
  const cell = state.cells[agent.occupyingH3];
  if (cell && cell.occupiedByUnitId === agent.agentId) {
    cell.occupiedByUnitId = null;
    markDirtyCell(state, cell.h3Index);
  }
  agent.occupyingH3 = null;
}
