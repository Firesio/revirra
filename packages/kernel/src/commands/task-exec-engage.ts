import { computeChassisStats } from "../helpers/chassis-math";
import {
  addMaterial,
  clamp,
  emitEvent,
  markDirtyAgent,
  markDirtyCell,
  markDirtyStructure,
  mergeMaterialRecords,
} from "../helpers/state-utils";
import type {
  AgentUnit,
  CatalogueData,
  DomainEvent,
  EngageInput,
  RetrofitId,
  WorldState,
  Wreck,
} from "../types/index";
import { dropPlatesToGround } from "../helpers/plate-store";
import { syncChassisCaps } from "./task-exec-service";

const SABOTAGE_DAMAGE_PCT = 25;
const SABOTAGE_TOOL_WEAR = 0.08;

export function completeEngage(
  state: WorldState,
  agent: AgentUnit,
  input: EngageInput,
  catalogue: CatalogueData,
  events: DomainEvent[],
): void {
  switch (input.verb) {
    case "occupy":
      executeOccupy(state, agent);
      return;
    case "lock":
      executeLock(state, agent, input, events);
      return;
    case "jam":
      agent.jammingUntilEpochMin = state.clock.epochMin + 60;
      agent.jammingRadiusKm = input.radiusKm ?? 8;
      markDirtyAgent(state, agent.agentId);
      return;
    case "sabotage":
      executeSabotage(state, agent, input.targetId, events);
      return;
    case "salvage":
      executeSalvage(state, agent, input.targetId, catalogue, events);
      return;
  }
}

function executeOccupy(state: WorldState, agent: AgentUnit): void {
  const cell = state.cells[agent.h3Index];
  if (!cell) {
    return;
  }
  cell.occupiedByUnitId = agent.agentId;
  agent.occupyingH3 = cell.h3Index;
  markDirtyCell(state, cell.h3Index);
  markDirtyAgent(state, agent.agentId);
}

function executeLock(
  state: WorldState,
  agent: AgentUnit,
  input: EngageInput,
  events: DomainEvent[],
): void {
  const s = state.structures[input.targetId];
  if (!s || s.ownerAgentId !== agent.agentId) {
    return;
  }
  s.locked = input.lockState ?? true;
  markDirtyStructure(state, s.structureId);
  emitEvent(state, events, {
    type: "STRUCTURE_LOCKED",
    agentId: agent.agentId,
    structureId: s.structureId,
    h3Index: s.h3Index,
    summary: `${agent.callsign} set interlock locked=${String(s.locked)} on ${s.structureId}`,
  });
}

function executeSabotage(
  state: WorldState,
  agent: AgentUnit,
  targetId: string,
  events: DomainEvent[],
): void {
  const s = state.structures[targetId];
  if (s && s.h3Index === agent.h3Index) {
    s.locked = false;
    s.integrityPct = clamp(s.integrityPct - SABOTAGE_DAMAGE_PCT, 0, 100);
    agent.chassis.subsystems.manipulator = clamp(agent.chassis.subsystems.manipulator - SABOTAGE_TOOL_WEAR, 0, 1);
    markDirtyAgent(state, agent.agentId);
    if (s.integrityPct < 50) {
      s.status = "FAULTED";
    }
    markDirtyStructure(state, s.structureId);
    emitEvent(state, events, {
      type: "STRUCTURE_SABOTAGED",
      agentId: agent.agentId,
      targetAgentId: s.ownerAgentId,
      targetNodeId: s.ownerNodeId,
      structureId: s.structureId,
      h3Index: s.h3Index,
      summary: `${agent.callsign} sabotaged ${s.structureId} (integrity ${s.integrityPct.toFixed(0)}%)`,
    });
    return;
  }
  displaceOccupant(state, agent, targetId);
}

function displaceOccupant(
  state: WorldState,
  agent: AgentUnit,
  targetId: string,
): void {
  const cell = state.cells[agent.h3Index];
  if (!cell || cell.occupiedByUnitId !== targetId) {
    return;
  }
  const displaced = state.agents[targetId];
  if (
    displaced?.spawnShieldUntilEpochMin !== undefined &&
    state.clock.epochMin < displaced.spawnShieldUntilEpochMin
  ) {
    return;
  }
  cell.occupiedByUnitId = null;
  if (displaced) {
    displaced.occupyingH3 = null;
    markDirtyAgent(state, displaced.agentId);
  }
  markDirtyCell(state, cell.h3Index);
}

function mountSalvagedRetrofits(
  agent: AgentUnit,
  mods: readonly RetrofitId[],
  catalogue: CatalogueData,
): RetrofitId[] {
  const left: RetrofitId[] = [];
  for (const mod of mods) {
    const slot = agent.auxRetrofits[0] === null ? 0 : agent.auxRetrofits[1] === null ? 1 : -1;
    if (slot === 0 || slot === 1) {
      agent.auxRetrofits[slot] = mod;
    } else {
      left.push(mod);
    }
  }
  syncChassisCaps(agent, catalogue);
  return left;
}

function executeSalvage(
  state: WorldState,
  agent: AgentUnit,
  targetId: string,
  catalogue: CatalogueData,
  events: DomainEvent[],
): void {
  if (targetId === "vault_cryo_core" || targetId === "bio_vault") {
    stripBioVaultCryoCore(state, agent, catalogue, events);
    return;
  }
  const wreck = state.wrecks[targetId];
  if (wreck && wreck.h3Index === agent.h3Index) {
    salvageWreck(state, agent, wreck, catalogue, events);
    return;
  }
  const disabled = state.agents[targetId];
  if (disabled && disabled.h3Index === agent.h3Index && disabled.lifecycleState === "SHUTDOWN") {
    mergeMaterialRecords(agent.inventory, disabled.inventory);
    disabled.inventory = {};
    dropPlatesToGround(state, { kind: "unit", unitId: disabled.agentId }, disabled.h3Index);
    markDirtyAgent(state, agent.agentId);
    markDirtyAgent(state, disabled.agentId);
  }
}

function salvageWreck(
  state: WorldState,
  agent: AgentUnit,
  wreck: Wreck,
  catalogue: CatalogueData,
  events: DomainEvent[],
): void {
  addMaterial(agent.inventory, "scrap_steel", wreck.recoverableScrapSteel);
  mergeMaterialRecords(agent.inventory, wreck.inventory);
  const left = mountSalvagedRetrofits(agent, wreck.auxRetrofits, catalogue);
  if (left.length > 0) {
    state.wrecks[wreck.wreckId] = { ...wreck, recoverableScrapSteel: 0, inventory: {}, auxRetrofits: left };
  } else {
    delete state.wrecks[wreck.wreckId];
  }
  markDirtyAgent(state, agent.agentId);
  emitEvent(state, events, {
    type: "WRECK_SALVAGED",
    agentId: agent.agentId,
    targetAgentId: wreck.formerAgentId,
    h3Index: agent.h3Index,
    summary: `${agent.callsign} salvaged wreck ${wreck.wreckId} (${wreck.formerSerial})${left.length > 0 ? ` — ${left.join(", ")} left behind, no free AUX bay` : ""}`,
  });
  accelerateNodeFoundryRebuild(state, agent, wreck.formerAgentId, events);
}

function accelerateNodeFoundryRebuild(
  state: WorldState,
  salvager: AgentUnit,
  formerAgentId: string,
  events: DomainEvent[],
): void {
  const former = state.agents[formerAgentId];
  if (!former || former.agentId === salvager.agentId || former.nodeId !== salvager.nodeId) {
    return;
  }
  const now = state.clock.realTimeMs;
  const idx = state.timers.findIndex(
    (t) => t.kind === "FOUNDRY_REBUILD" && t.agentId === formerAgentId,
  );
  const timer = idx >= 0 ? state.timers[idx] : undefined;
  if (!timer) {
    return;
  }
  const remainingMs = Math.max(0, timer.dueRealMs - now);
  const halved = Math.round(remainingMs / 2);
  state.timers[idx] = { ...timer, dueRealMs: now + halved };
  emitEvent(state, events, {
    type: "FOUNDRY_FAB_ACCELERATED",
    agentId: salvager.agentId,
    targetAgentId: formerAgentId,
    h3Index: salvager.h3Index,
    summary: `Orbital Foundry fabrication cycle for NODE:${former.nodeId} accelerated by recovered hull material — remaining ${Math.round(halved / 60000)} min`,
    data: { remainingMin: Math.round(halved / 60000) },
  });
}

function stripBioVaultCryoCore(
  state: WorldState,
  agent: AgentUnit,
  catalogue: CatalogueData,
  events: DomainEvent[],
): void {
  const cell = state.cells[agent.h3Index];
  const poi = cell?.poi;
  if (!cell || !poi || poi.type !== "bio_vault" || !poi.intactCryoCore) {
    return;
  }
  const stats = computeChassisStats(agent, catalogue);
  const killed = poi.bioSamplesRemaining ?? 0;
  poi.intactCryoCore = false;
  poi.cryoCoreStrippedAtEpochMin = state.clock.epochMin;
  poi.cryoCoreStrippedBy = agent.agentId;
  poi.necroticSamples = killed;
  poi.bioSamplesRemaining = 0;
  agent.chassis.batteryKwh = clamp(agent.chassis.batteryKwh + 4.5, 0, stats.batteryMaxKwh);
  addMaterial(agent.inventory, "copper", 18);
  addMaterial(agent.inventory, "precision_parts", 1);
  markDirtyCell(state, cell.h3Index);
  markDirtyAgent(state, agent.agentId);
  emitEvent(state, events, {
    type: "VAULT_STRIPPED",
    agentId: agent.agentId,
    h3Index: cell.h3Index,
    summary: `${agent.callsign} stripped Bio-Vault cryo-core (+4.5 kWh, Cu, precision_parts) — ${killed} bio_samples necrotic`,
    data: { necroticSamples: killed },
  });
}
