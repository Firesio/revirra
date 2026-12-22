import { checkBomShortfall, deductBomMaterials } from "../guards/bom-and-power";
import { computeChassisStats } from "../helpers/chassis-math";
import {
  STRUCTURE_UPGRADE_BOMS,
  addMaterial,
  canNodeAccessStructure,
  clamp,
  emitEvent,
  markDirtyAgent,
  markDirtyCell,
  markDirtyStructure,
  mergeMaterialRecords,
  pushWakeTrigger,
  removeMaterial,
} from "../helpers/state-utils";
import type {
  AgentUnit,
  CatalogueData,
  DomainEvent,
  GiveInput,
  MaterialRecord,
  ServiceInput,
  WorldState,
} from "../types/index";
import { SUBSYSTEM_IDS } from "../types/index";

const PEER_TRANSFER_EFFICIENCY = 0.9;
const RECHARGE_BURST_KWH = 6.0;

export function completeService(
  state: WorldState,
  agent: AgentUnit,
  input: ServiceInput,
  catalogue: CatalogueData,
  events: DomainEvent[],
): void {
  if (input.action === "retrofit") {
    executeRetrofit(state, agent, input, catalogue, events);
    return;
  }
  if (input.action === "upgrade") {
    executeUpgrade(state, agent, input.targetId, events);
    return;
  }
  if (input.action === "tow") {
    executeTow(state, agent, input.targetId, input.targetH3, events);
    return;
  }
  const targetAgent =
    input.targetId === "self" || input.targetId === agent.agentId
      ? agent
      : state.agents[input.targetId];
  if (targetAgent) {
    serviceAgent(state, agent, targetAgent, input.action, catalogue, events);
    return;
  }
  const structure = state.structures[input.targetId];
  if (structure && input.action === "repair") {
    structure.integrityPct = clamp(structure.integrityPct + 35, 0, 100);
    if (structure.status === "FAULTED" && structure.integrityPct >= 50) {
      structure.status = "OPERATIONAL";
    }
    markDirtyStructure(state, structure.structureId);
  }
}

/** Materials can leave the cell while a task runs; report it instead of fitting for free. */
function reportLostBom(
  state: WorldState,
  agent: AgentUnit,
  bom: MaterialRecord,
  what: string,
  events: DomainEvent[],
): boolean {
  const fault = checkBomShortfall(state, agent, bom);
  if (fault === null) {
    return false;
  }
  emitEvent(state, events, {
    type: "TASK_INTERRUPTED",
    agentId: agent.agentId,
    h3Index: agent.h3Index,
    summary: `${agent.callsign} ${what} abandoned: ${fault.message}`,
    data: { code: fault.code },
  });
  return true;
}

function executeUpgrade(
  state: WorldState,
  agent: AgentUnit,
  structureId: string,
  events: DomainEvent[],
): void {
  const s = state.structures[structureId];
  if (!s || s.status !== "OPERATIONAL" || s.tier >= 3) {
    return;
  }
  const nextTier: 2 | 3 = s.tier === 1 ? 2 : 3;
  const bom = STRUCTURE_UPGRADE_BOMS[nextTier];
  if (reportLostBom(state, agent, bom, `refit of ${s.structureId}`, events)) {
    return;
  }
  deductBomMaterials(state, agent, bom);
  s.tier = nextTier;
  mergeMaterialRecords(s.materialCostPaid, bom);
  markDirtyStructure(state, s.structureId);
  markDirtyAgent(state, agent.agentId);
  const label = nextTier === 2 ? "MK-II" : "MK-III";
  emitEvent(state, events, {
    type: "STRUCTURE_UPGRADED",
    agentId: agent.agentId,
    structureId: s.structureId,
    h3Index: s.h3Index,
    summary: `${agent.callsign} refitted ${s.template} (${s.structureId}) to ${label}`,
    data: { tier: nextTier },
  });
}

function executeTow(
  state: WorldState,
  actor: AgentUnit,
  targetAgentId: string,
  targetH3: string | undefined,
  events: DomainEvent[],
): void {
  const peer = state.agents[targetAgentId];
  const dest = targetH3 ? state.cells[targetH3] : undefined;
  if (!peer || !dest || actor.loadout !== "HAULER" || peer.h3Index !== actor.h3Index) {
    return;
  }
  const flooded = dest.fordableRuin && dest.fordFloodedUntilEpochMin > state.clock.epochMin;
  if ((dest.isWater && !dest.fordableRuin) || flooded) {
    return;
  }
  const prevH3 = actor.h3Index;
  actor.h3Index = dest.h3Index;
  peer.h3Index = dest.h3Index;
  markDirtyAgent(state, actor.agentId);
  markDirtyAgent(state, peer.agentId);
  emitEvent(state, events, {
    type: "UNIT_TOWED",
    agentId: actor.agentId,
    targetAgentId: peer.agentId,
    h3Index: dest.h3Index,
    summary: `${actor.callsign} towed ${peer.callsign} from h3:${prevH3} to h3:${dest.h3Index}`,
  });
}

function serviceAgent(
  state: WorldState,
  actor: AgentUnit,
  target: AgentUnit,
  action: "recharge" | "repair",
  catalogue: CatalogueData,
  events: DomainEvent[],
): void {
  if (action === "recharge") {
    rechargeUnit(state, actor, target, catalogue);
  } else {
    target.chassis.hullPct = clamp(target.chassis.hullPct + 25, 0, 100);
    for (const sub of SUBSYSTEM_IDS) {
      target.chassis.subsystems[sub] = clamp(
        target.chassis.subsystems[sub] + 0.25,
        0,
        1,
      );
    }
  }
  markDirtyAgent(state, actor.agentId);
  markDirtyAgent(state, target.agentId);
  emitEvent(state, events, {
    type: "UNIT_SERVICED",
    agentId: actor.agentId,
    targetAgentId: target.agentId,
    h3Index: target.h3Index,
    summary: `${actor.callsign} performed ${action} on ${target.callsign}`,
  });
}

function rechargeUnit(
  state: WorldState,
  actor: AgentUnit,
  target: AgentUnit,
  catalogue: CatalogueData,
): void {
  const maxKwh = computeChassisStats(target, catalogue).batteryMaxKwh;
  const room = Math.max(0, maxKwh - target.chassis.batteryKwh);
  let added = drawLocalBusKwh(state, actor, target.h3Index, Math.min(room, RECHARGE_BURST_KWH));
  if (added <= 0 && actor.agentId !== target.agentId) {
    const give = Math.min(3.0, room / PEER_TRANSFER_EFFICIENCY, Math.max(0, actor.chassis.batteryKwh - 2.0));
    actor.chassis.batteryKwh -= give;
    added = give * PEER_TRANSFER_EFFICIENCY;
  }
  target.chassis.batteryKwh = clamp(target.chassis.batteryKwh + added, 0, maxKwh);
  if (target.lifecycleState === "SHUTDOWN" && target.chassis.batteryKwh > 0.5) {
    target.lifecycleState = "ACTIVE";
    pushWakeTrigger(target, "W1_BOOT_OR_TOUCHDOWN");
  }
}

/** Draws from co-located storage banks first, then the hex bus surplus buffer. */
export function drawLocalBusKwh(
  state: WorldState,
  requester: AgentUnit,
  h3Index: string,
  wantedKwh: number,
): number {
  let drawn = 0;
  for (const s of Object.values(state.structures)) {
    if (drawn >= wantedKwh) {
      break;
    }
    const accessible = canNodeAccessStructure(requester, s);
    if (s.h3Index !== h3Index || s.status !== "OPERATIONAL" || !accessible || s.storedKwh <= 0) {
      continue;
    }
    const take = Math.min(s.storedKwh, wantedKwh - drawn);
    s.storedKwh -= take;
    drawn += take;
    markDirtyStructure(state, s.structureId);
  }
  const cell = state.cells[h3Index];
  if (cell && drawn < wantedKwh && cell.busBufferKwh > 0) {
    const take = Math.min(cell.busBufferKwh, wantedKwh - drawn);
    cell.busBufferKwh -= take;
    drawn += take;
    markDirtyCell(state, cell.h3Index);
  }
  return drawn;
}

function executeRetrofit(
  state: WorldState,
  agent: AgentUnit,
  input: ServiceInput,
  catalogue: CatalogueData,
  events: DomainEvent[],
): void {
  if (!input.module) {
    return;
  }
  if (input.removeModule) {
    const idx = agent.auxRetrofits.indexOf(input.module);
    if (idx === 0 || idx === 1) {
      agent.auxRetrofits[idx] = null;
      syncChassisCaps(agent, catalogue);
      markDirtyAgent(state, agent.agentId);
    }
    return;
  }
  const slot = agent.auxRetrofits[0] === null ? 0 : agent.auxRetrofits[1] === null ? 1 : -1;
  if (slot !== 0 && slot !== 1) {
    return;
  }
  const moduleBom = catalogue.retrofits[input.module].bom;
  if (reportLostBom(state, agent, moduleBom, `retrofit ${input.module}`, events)) {
    return;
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
}

function syncChassisCaps(agent: AgentUnit, catalogue: CatalogueData): void {
  const stats = computeChassisStats(agent, catalogue);
  agent.chassis.batteryMaxKwh = stats.batteryMaxKwh;
  agent.chassis.cargoCapacityKg = stats.cargoCapacityKg;
  agent.chassis.batteryKwh = Math.min(agent.chassis.batteryKwh, stats.batteryMaxKwh);
}

export function completeGive(
  state: WorldState,
  agent: AgentUnit,
  input: GiveInput,
  events: DomainEvent[],
): void {
  const peer = state.agents[input.targetAgentId];
  if (!peer || peer.h3Index !== agent.h3Index) {
    return;
  }
  const moved = removeMaterial(agent.inventory, input.item, input.qty);
  if (moved <= 0) {
    return;
  }
  addMaterial(peer.inventory, input.item, moved);
  markDirtyAgent(state, agent.agentId);
  markDirtyAgent(state, peer.agentId);
  emitEvent(state, events, {
    type: "CARGO_TRANSFERRED",
    agentId: agent.agentId,
    targetAgentId: peer.agentId,
    h3Index: agent.h3Index,
    summary: `${agent.callsign} transferred ${moved} ${input.item} to ${peer.callsign}`,
    data: { item: input.item, qty: moved },
  });
}
