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

export interface EffortEstimate {
  readonly minutes: number;
  readonly kwh: number;
}

export function estimateLeg(
  state: WorldState,
  fromH3: H3Index,
  toH3: H3Index,
  stats: EffectiveChassisStats,
): EffortEstimate {
  const from = state.cells[fromH3];
  const to = state.cells[toH3];
  const distKm = from && to ? Math.max(0.8, haversineKm(from.lat, from.lon, to.lat, to.lon)) : 0.8;
  const slope = from && to ? Math.max(0, (to.elevationM - from.elevationM) / 100) : 0;
  const speedKmPerMin = (stats.driveSpeedMs * 4.5 * 60) / 1000;
  const flatMinutes = distKm / Math.max(speedKmPerMin, 0.01);
  return {
    minutes: Math.min(21, Math.max(6, Math.round(flatMinutes * (1 + slope * 0.25)))),
    kwh: Number(Math.max(0.2, distKm * 0.12 * (1 + slope * 0.3)).toFixed(3)),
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

/** Ends the current leg and says what the drive does next. */
export function finishLeg(
  state: WorldState,
  agent: AgentUnit,
  task: QueuedTask,
  input: NavigateInput,
  catalogue: CatalogueData,
  events: DomainEvent[],
): "driving" | "arrived" | "blocked" {
  const dest = task.legH3 ? state.cells[task.legH3] : undefined;
  if (dest && findHexPath(state, agent.h3Index, dest.h3Index, agent.agentId).length === 1) {
    enterCell(state, agent, dest.h3Index, events);
  }
  if (agent.h3Index === input.targetH3) {
    return "arrived";
  }
  if (plotNextLeg(state, agent, task, input, catalogue)) {
    return "driving";
  }
  emitEvent(state, events, {
    type: "TASK_INTERRUPTED",
    agentId: agent.agentId,
    h3Index: agent.h3Index,
    summary: `${agent.callsign} halted @ h3:${agent.h3Index}: no drivable way on to h3:${input.targetH3} (flooded or obstructed)`,
  });
  return "blocked";
}

function enterCell(state: WorldState, agent: AgentUnit, h3Index: H3Index, events: DomainEvent[]): void {
  releaseOccupation(state, agent);
  const previous = agent.h3Index;
  agent.h3Index = h3Index;
  const cell = state.cells[h3Index];
  if (cell && cell.discoveredBy === null) {
    cell.discoveredBy = agent.agentId;
    cell.discoveredAtEpochMin = state.clock.epochMin;
    markDirtyCell(state, h3Index);
  }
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
