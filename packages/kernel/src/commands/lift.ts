/**
 * Orbital lift: one of the node's pods comes down, takes the chassis up a ballistic arc and
 * sets it down anywhere on Earth. Structures and heavy cargo stay behind.
 */

import { ballisticFlightMin } from "../helpers/ballistics";
import { collectHexRing, haversineKm } from "../helpers/hex-math";
import { emitEvent, hasActiveWeather, hasLandingPad, isFordFlooded, markDirtyAgent } from "../helpers/state-utils";
import { nextInt } from "../prng";
import { releaseOccupation } from "./navigation";
import { done, undone, type TaskReport } from "./task-report";
import type { AgentUnit, DomainEvent, H3Index, HexCell, LiftInput, WorldState } from "../types/index";

export const LIFT_PODS_PER_NODE = 2;
export const LIFT_MAX_CARGO_KG = 80;
export const LIFT_MIN_RANGE_KM = 40;
/** From the call to the pod standing beside the chassis with its hatch open. */
export const POD_DESCENT_MIN = 30;
const POD_TURNAROUND_MIN = 36 * 60;
/** Without a pad the retro burn leaves the pod up to this many cells off. */
const SCATTER_RINGS = 2;
/** The plasma trail of a descent is visible this far away. */
const TRAIL_VISIBLE_KM = 300;

export function podsReady(state: WorldState, nodeId: string): number {
  const away = (state.podsReturningByNode[nodeId] ?? []).filter((at) => at > state.clock.epochMin);
  return LIFT_PODS_PER_NODE - away.length;
}

/** When the next pod of this node is serviced and fuelled again; null when one is waiting now. */
export function nextPodAtEpochMin(state: WorldState, nodeId: string): number | null {
  return podsReady(state, nodeId) > 0 ? null : Math.min(...(state.podsReturningByNode[nodeId] ?? []));
}

/** Through acid fog a pod finds only the beacon of a landing pad. */
export function isStormOver(state: WorldState, cell: HexCell): boolean {
  if (hasActiveWeather(state, "acid_fog", cell) && !hasLandingPad(state, cell.h3Index)) return true;
  return hasActiveWeather(state, "acid_dust_front", cell) || hasActiveWeather(state, "acid_monsoon", cell);
}

/** The pod is loaded: it leaves, unless a storm closed either end while it was on its way. */
export function launchLift(state: WorldState, agent: AgentUnit, input: LiftInput, events: DomainEvent[]): TaskReport {
  const from = state.cells[agent.h3Index];
  const to = state.cells[input.targetH3];
  if (!from || !to || isStormOver(state, from) || isStormOver(state, to)) {
    return undone(`pod waved off, a storm closed ${from && isStormOver(state, from) ? "the launch site" : "the landing ground"}; the pod is back in orbit and ready`);
  }
  const distanceKm = haversineKm(from.lat, from.lon, to.lat, to.lon);
  const now = state.clock.epochMin;
  const flightMin = Math.max(1, Math.round(ballisticFlightMin(distanceKm)));
  const busy = (state.podsReturningByNode[agent.nodeId] ?? []).filter((at) => at > now);
  state.podsReturningByNode[agent.nodeId] = [...busy, now + flightMin + POD_TURNAROUND_MIN];
  releaseOccupation(state, agent);
  agent.lifecycleState = "IN_TRANSIT";
  agent.transit = { fromH3: from.h3Index, toH3: to.h3Index, launchedAtEpochMin: now, landsAtEpochMin: now + flightMin };
  markDirtyAgent(state, agent.agentId);
  emitEvent(state, events, {
    type: "LIFT_LAUNCHED",
    agentId: agent.agentId,
    h3Index: from.h3Index,
    summary: `${agent.callsign} lifted off from h3:${from.h3Index}: ${String(Math.round(distanceKm))} km to h3:${to.h3Index}, ${String(flightMin)} min in flight`,
    data: { toH3: to.h3Index, distanceKm: Math.round(distanceKm), flightMin },
  });
  return done(`the pod is away with this chassis, touchdown near h3:${to.h3Index} in ${String(flightMin)} min`);
}

/** Keeps a chassis in flight until its landing time. */
export function advanceTransit(state: WorldState, agent: AgentUnit, events: DomainEvent[]): void {
  if (!agent.transit || state.clock.epochMin < agent.transit.landsAtEpochMin) {
    return;
  }
  const target = agent.transit.toH3;
  delete agent.transit;
  agent.lifecycleState = "ACTIVE";
  touchDown(state, agent, target, events);
}

/** Puts a chassis on the ground at or near `targetH3` and lets everybody around see the trail. */
export function touchDown(state: WorldState, agent: AgentUnit, targetH3: H3Index, events: DomainEvent[]): void {
  agent.h3Index = pickTouchdownCell(state, targetH3);
  markDirtyAgent(state, agent.agentId);
  const cell = state.cells[agent.h3Index];
  const precision = agent.h3Index === targetH3 ? "" : ` (aimed at h3:${targetH3}; no landing pad there)`;
  emitEvent(state, events, {
    type: "POD_LANDED",
    agentId: agent.agentId,
    h3Index: agent.h3Index,
    ...(cell ? { area: { lat: cell.lat, lon: cell.lon, radiusKm: TRAIL_VISIBLE_KM } } : {}),
    summary: `Descent trail: a pod set down ${agent.callsign} (NODE:${agent.nodeId}) at h3:${agent.h3Index}${precision}`,
  });
}

function pickTouchdownCell(state: WorldState, targetH3: H3Index): H3Index {
  if (hasLandingPad(state, targetH3)) {
    return targetH3;
  }
  const ground = collectHexRing(state, targetH3, SCATTER_RINGS).filter((h3) => {
    const cell = state.cells[h3];
    return cell !== undefined && !cell.isWater && !isFordFlooded(state, cell);
  });
  if (ground.length === 0) {
    return targetH3;
  }
  const roll = nextInt(state.rngState, 0, ground.length - 1);
  state.rngState = roll.nextState;
  return ground[roll.value] ?? targetH3;
}
