/** Keeping things up: anybody can mend anything they can reach, and it takes steel. */

import { deductBomMaterials, repairableByPct } from "../guards/bom-and-power";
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
