/** Keeping things up: anybody can mend anything they can reach, and it takes steel. */

import { countAvailableMaterial, deductBomMaterials, repairableByPct } from "../guards/bom-and-power";
import { formatAmount } from "../helpers/cargo-rack";
import { clamp, emitEvent, markDirtyAgent, markDirtyStructure } from "../helpers/state-utils";
import { leaveTrace, toOwner } from "../helpers/traces";
import type { AgentUnit, CatalogueData, DomainEvent, StructureInstance, WorldState } from "../types/index";
import { SUBSYSTEM_IDS } from "../types/index";
import { done, undone, type TaskReport } from "./task-report";

const BACK_IN_SERVICE_PCT = 50;

export function executeRepair(state: WorldState, agent: AgentUnit, targetId: string, catalogue: CatalogueData, events: DomainEvent[]): TaskReport {
  const unit = targetId === "self" ? agent : state.agents[targetId];
  if (unit) {
    return unit.h3Index === agent.h3Index ? repairUnit(state, agent, unit, catalogue, events) : undone("the other chassis is gone from this cell");
  }
  const structure = state.structures[targetId];
  return structure ? repairStructure(state, agent, structure, catalogue, events) : undone("the structure is gone");
}

/** Water carries the acid off the plating; half of the water needed takes off half of the film. */
export function executeWash(state: WorldState, actor: AgentUnit, targetId: string, catalogue: CatalogueData, events: DomainEvent[]): TaskReport {
  const target = targetId === "self" ? actor : state.agents[targetId];
  if (target?.h3Index !== actor.h3Index) return undone("the other chassis is gone from this cell");
  const film = target.acidFilm ?? 0;
  const waterKg = Math.min(film * catalogue.fog.washWaterKg, countAvailableMaterial(state, actor, "fresh_water"));
  if (waterKg <= 0) return undone(film > 0 ? "no fresh_water within reach" : `no acid film on ${target.callsign}`);
  deductBomMaterials(state, actor, { fresh_water: waterKg });
  const left = film - waterKg / catalogue.fog.washWaterKg;
  if (left > 0.01) target.acidFilm = left;
  else delete target.acidFilm;
  markDirtyAgent(state, target.agentId);
  if (target.agentId !== actor.agentId) leaveTrace(state, actor, `washed ${target.callsign}`);
  emitEvent(state, events, {
    type: "UNIT_SERVICED",
    agentId: actor.agentId,
    targetAgentId: target.agentId,
    h3Index: target.h3Index,
    summary: `${actor.callsign} washed the acid off ${target.callsign}`,
    data: { deed: "washed the acid off this chassis" },
  });
  return done(`${target.callsign} washed with ${formatAmount("fresh_water", waterKg)}, acid film ${String(Math.round((target.acidFilm ?? 0) * 100))}%`);
}

/** Worn systems are set right by hand; only plating takes steel. */
function repairUnit(state: WorldState, actor: AgentUnit, target: AgentUnit, catalogue: CatalogueData, events: DomainEvent[]): TaskReport {
  const { pct, steelKg } = repairableByPct(state, actor, target, catalogue);
  deductBomMaterials(state, actor, { scrap_steel: steelKg });
  target.chassis.hullPct = clamp(target.chassis.hullPct + pct, 0, 100);
  for (const sub of SUBSYSTEM_IDS) {
    target.chassis.subsystems[sub] = clamp(target.chassis.subsystems[sub] + 0.25, 0, 1);
  }
  markDirtyAgent(state, target.agentId);
  if (target.agentId !== actor.agentId) leaveTrace(state, actor, `repaired ${target.callsign}`);
  emitEvent(state, events, {
    type: "UNIT_SERVICED",
    agentId: actor.agentId,
    targetAgentId: target.agentId,
    h3Index: target.h3Index,
    summary: `${actor.callsign} repaired ${target.callsign}`,
    data: { deed: "repaired this chassis" },
  });
  const worst = Math.min(...SUBSYSTEM_IDS.map((sub) => target.chassis.subsystems[sub]));
  const steel = steelKg > 0 ? `, ${formatAmount("scrap_steel", steelKg)} used` : "";
  return done(`${target.callsign} repaired, hull ${target.chassis.hullPct.toFixed(0)}%, most worn system at ${(worst * 100).toFixed(0)}%${steel}`);
}

function repairStructure(state: WorldState, agent: AgentUnit, s: StructureInstance, catalogue: CatalogueData, events: DomainEvent[]): TaskReport {
  const { pct, steelKg } = repairableByPct(state, agent, s, catalogue);
  if (pct <= 0) return undone("no scrap_steel within reach to repair it with");
  deductBomMaterials(state, agent, { scrap_steel: steelKg });
  s.integrityPct = clamp(s.integrityPct + pct, 0, 100);
  const isBack = s.status === "FAULTED" && s.integrityPct >= BACK_IN_SERVICE_PCT;
  if (isBack) s.status = "OPERATIONAL";
  markDirtyStructure(state, s.structureId);
  leaveTrace(state, agent, `repaired ${s.template} ${s.structureId}`);
  emitEvent(state, events, {
    type: "STRUCTURE_REPAIRED",
    agentId: agent.agentId,
    ...toOwner(state, agent, s),
    structureId: s.structureId,
    h3Index: s.h3Index,
    summary: `${agent.callsign} repaired ${s.template} (${s.structureId}) to ${s.integrityPct.toFixed(0)}%`,
  });
  return done(`${s.structureId} repaired to ${s.integrityPct.toFixed(0)}%${isBack ? ", back in service" : ""}, ${formatAmount("scrap_steel", steelKg)} used`);
}
