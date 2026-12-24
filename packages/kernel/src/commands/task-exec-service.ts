import { checkBomShortfall, deductBomMaterials } from "../guards/bom-and-power";
import { leaveTrace, toOwner } from "../helpers/traces";
import { formatLoad, leftBehindNote, loadOrSetDown } from "../helpers/cargo-rack";
import { computeChassisStats } from "../helpers/chassis-math";
import {
  STRUCTURE_UPGRADE_BOMS,
  isFordFlooded,
  emitEvent,
  markDirtyAgent,
  markDirtyStructure,
  mergeMaterialRecords,
} from "../helpers/state-utils";
import type {
  AgentUnit,
  CatalogueData,
  DomainEvent,
  MaterialRecord,
  RetrofitId,
  ServiceInput,
  WorldState,
} from "../types/index";
import { executeRepair, executeWash } from "./task-exec-repair";
import { done, undone, type TaskReport } from "./task-report";

/** Every service but recharge, which runs in cycles of its own. */
export function completeService(
  state: WorldState,
  agent: AgentUnit,
  input: ServiceInput,
  catalogue: CatalogueData,
  events: DomainEvent[],
): TaskReport {
  switch (input.action) {
    case "retrofit":
      return executeRetrofit(state, agent, input, catalogue, events);
    case "upgrade":
      return executeUpgrade(state, agent, input.targetId, events);
    case "tow":
      return executeTow(state, agent, input.targetId, input.targetH3, events);
    case "wash":
      return executeWash(state, agent, input.targetId, catalogue, events);
    default:
      return executeRepair(state, agent, input.targetId, catalogue, events);
  }
}

/** Materials can leave the cell while a task runs; report it instead of fitting for free. */
function lostBom(state: WorldState, agent: AgentUnit, bom: MaterialRecord): TaskReport | null {
  const fault = checkBomShortfall(state, agent, bom);
  return fault === null ? null : undone(fault.message);
}

function executeUpgrade(
  state: WorldState,
  agent: AgentUnit,
  structureId: string,
  events: DomainEvent[],
): TaskReport {
  const s = state.structures[structureId];
  if (!s || s.status !== "OPERATIONAL" || s.tier >= 3) {
    return undone("the structure can no longer be refitted");
  }
  const nextTier: 2 | 3 = s.tier === 1 ? 2 : 3;
  const bom = STRUCTURE_UPGRADE_BOMS[nextTier];
  const lost = lostBom(state, agent, bom);
  if (lost) {
    return lost;
  }
  deductBomMaterials(state, agent, bom);
  s.tier = nextTier;
  mergeMaterialRecords(s.materialCostPaid, bom);
  markDirtyStructure(state, s.structureId);
  markDirtyAgent(state, agent.agentId);
  const label = nextTier === 2 ? "MK-II" : "MK-III";
  leaveTrace(state, agent, `refitted ${s.template} ${s.structureId} to ${label}`);
  emitEvent(state, events, {
    type: "STRUCTURE_UPGRADED",
    agentId: agent.agentId,
    ...toOwner(state, agent, s),
    structureId: s.structureId,
    h3Index: s.h3Index,
    summary: `${agent.callsign} refitted ${s.template} (${s.structureId}) to ${label}`,
    data: { tier: nextTier },
  });
  return done(`${s.template} ${s.structureId} is now ${label}`);
}

function executeTow(
  state: WorldState,
  actor: AgentUnit,
  targetAgentId: string,
  targetH3: string | undefined,
  events: DomainEvent[],
): TaskReport {
  const peer = state.agents[targetAgentId];
  const dest = targetH3 ? state.cells[targetH3] : undefined;
  if (!peer || !dest || actor.loadout !== "HAULER" || peer.h3Index !== actor.h3Index) {
    return undone("the other chassis is gone from this cell");
  }
  const flooded = isFordFlooded(state, dest);
  if ((dest.isWater && !dest.fordableRuin) || flooded) {
    return undone("the way there is under water");
  }
  const prevH3 = actor.h3Index;
  actor.h3Index = dest.h3Index;
  peer.h3Index = dest.h3Index;
  markDirtyAgent(state, actor.agentId);
  markDirtyAgent(state, peer.agentId);
  leaveTrace(state, actor, `towed ${peer.callsign} here`);
  emitEvent(state, events, {
    type: "UNIT_TOWED",
    agentId: actor.agentId,
    targetAgentId: peer.agentId,
    h3Index: dest.h3Index,
    summary: `${actor.callsign} towed ${peer.callsign} from h3:${prevH3} to h3:${dest.h3Index}`,
  });
  return done(`${peer.callsign} towed to h3:${dest.h3Index}`);
}

function executeRetrofit(
  state: WorldState,
  agent: AgentUnit,
  input: ServiceInput,
  catalogue: CatalogueData,
  events: DomainEvent[],
): TaskReport {
  if (!input.module) {
    return undone("no AUX module named");
  }
  if (input.removeModule) {
    return removeModule(state, agent, input.module, catalogue);
  }
  const slot = agent.auxRetrofits[0] === null ? 0 : agent.auxRetrofits[1] === null ? 1 : -1;
  if (slot !== 0 && slot !== 1) {
    return undone("both AUX bays are taken");
  }
  const moduleBom = catalogue.retrofits[input.module].bom;
  const lost = lostBom(state, agent, moduleBom);
  if (lost) {
    return lost;
  }
  deductBomMaterials(state, agent, moduleBom);
  agent.auxRetrofits[slot] = input.module;
  syncChassisCaps(agent, catalogue);
  markDirtyAgent(state, agent.agentId);
  emitEvent(state, events, {
    type: "UNIT_SERVICED",
    agentId: agent.agentId,
    h3Index: agent.h3Index,
    summary: `${agent.callsign} mounted AUX retrofit ${input.module}`,
  });
  return done(`${input.module} fitted in AUX-${String(slot + 1)}`);
}

/** The module comes apart into what it was made from. */
function removeModule(state: WorldState, agent: AgentUnit, module: RetrofitId, catalogue: CatalogueData): TaskReport {
  const idx = agent.auxRetrofits.indexOf(module);
  if (idx !== 0 && idx !== 1) {
    return undone(`${module} is not fitted`);
  }
  agent.auxRetrofits[idx] = null;
  syncChassisCaps(agent, catalogue);
  const { bom } = catalogue.retrofits[module];
  const left = loadOrSetDown(state, agent, catalogue, bom);
  return done(`${module} taken out of AUX-${String(idx + 1)}, ${formatLoad(bom)} recovered${leftBehindNote(left)}`);
}

export function syncChassisCaps(agent: AgentUnit, catalogue: CatalogueData): void {
  const stats = computeChassisStats(agent, catalogue);
  agent.chassis.batteryMaxKwh = stats.batteryMaxKwh;
  agent.chassis.cargoCapacityKg = stats.cargoCapacityKg;
  agent.chassis.batteryKwh = Math.min(agent.chassis.batteryKwh, stats.batteryMaxKwh);
}
