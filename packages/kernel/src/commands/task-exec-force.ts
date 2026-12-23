/** Forcing what does not give way: a coupling, a lock, or a chassis that bars a pass. */

import { structureKg } from "../helpers/structure-end";
import { clamp, emitEvent, markDirtyAgent, markDirtyCell, markDirtyStructure } from "../helpers/state-utils";
import { leaveTrace, toOwner } from "../helpers/traces";
import type { AgentUnit, CatalogueData, DomainEvent, StructureInstance, WorldState } from "../types/index";
import { done, undone, type TaskReport } from "./task-report";

const MAX_DAMAGE_PCT = 25;
const TOOL_WEAR = 0.08;
const OUT_OF_SERVICE_BELOW_PCT = 50;

export function executeSabotage(state: WorldState, agent: AgentUnit, targetId: string, catalogue: CatalogueData, events: DomainEvent[]): TaskReport {
  const s = state.structures[targetId];
  if (!s || s.h3Index !== agent.h3Index) {
    return displaceOccupant(state, agent, targetId);
  }
  const wasLocked = s.locked;
  s.locked = false;
  const damagePct = Math.min(MAX_DAMAGE_PCT, (100 * catalogue.wear.forcedKgPerJob) / structureKg(s, catalogue));
  s.integrityPct = clamp(s.integrityPct - damagePct, 0, 100);
  agent.chassis.subsystems.manipulator = clamp(agent.chassis.subsystems.manipulator - TOOL_WEAR, 0, 1);
  if (s.integrityPct < OUT_OF_SERVICE_BELOW_PCT && s.status === "OPERATIONAL") {
    s.status = "FAULTED";
  }
  markDirtyAgent(state, agent.agentId);
  markDirtyStructure(state, s.structureId);
  leaveTrace(state, agent, `${wasLocked ? "broke the lock of" : "damaged"} ${s.template} ${s.structureId}`);
  reportSabotage(state, agent, s, events);
  return done(`${s.structureId} damaged to ${s.integrityPct.toFixed(0)}%${s.status === "FAULTED" ? ", out of service" : ""}${wasLocked ? ", its lock is broken" : ""}`);
}

function reportSabotage(state: WorldState, agent: AgentUnit, s: StructureInstance, events: DomainEvent[]): void {
  const damage = `${s.structureId} (integrity ${s.integrityPct.toFixed(0)}%)`;
  const seenBy = toOwner(state, agent, s);
  emitEvent(state, events, {
    type: "STRUCTURE_SABOTAGED",
    agentId: agent.agentId,
    ...seenBy,
    structureId: s.structureId,
    h3Index: s.h3Index,
    summary: `${agent.callsign} sabotaged ${damage}`,
  });
  if (!seenBy.targetNodeId && s.ownerNodeId !== agent.nodeId) {
    emitEvent(state, events, {
      type: "STRUCTURE_TAMPERED",
      targetNodeId: s.ownerNodeId,
      structureId: s.structureId,
      h3Index: s.h3Index,
      summary: `Somebody forced ${damage} at h3:${s.h3Index}: no chassis or sensor_mast of yours was near enough to see who; traces on that cell may tell`,
    });
  }
}

/** Works from the cell itself or from one next to it, since nobody can drive onto a held cell. */
function displaceOccupant(state: WorldState, agent: AgentUnit, targetId: string): TaskReport {
  const displaced = state.agents[targetId];
  const cell = displaced?.occupyingH3 ? state.cells[displaced.occupyingH3] : undefined;
  const isInReach = cell !== undefined && (cell.h3Index === agent.h3Index || cell.neighbors.includes(agent.h3Index));
  if (!displaced || !cell || !isInReach || cell.occupiedByUnitId !== targetId) {
    return undone("the target is no longer here");
  }
  if (displaced.spawnShieldUntilEpochMin !== undefined && state.clock.epochMin < displaced.spawnShieldUntilEpochMin) {
    return undone(`${displaced.callsign} has only just landed and stands fast`);
  }
  cell.occupiedByUnitId = null;
  displaced.occupyingH3 = null;
  markDirtyAgent(state, displaced.agentId);
  markDirtyCell(state, cell.h3Index);
  leaveTrace(state, agent, `pushed ${displaced.callsign} off its hold`, cell.h3Index);
  return done(`${displaced.callsign} pushed off, the way is free`);
}
