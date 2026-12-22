import { formatLoad, leftBehindNote, loadOrSetDown } from "../helpers/cargo-rack";
import { computeChassisStats } from "../helpers/chassis-math";
import { collectHexRing } from "../helpers/hex-math";
import {
  addMaterial,
  clamp,
  emitEvent,
  markDirtyAgent,
  markDirtyCell,
  markDirtyStructure,
} from "../helpers/state-utils";
import type {
  AgentUnit,
  CatalogueData,
  DomainEvent,
  EngageInput,
  RetrofitId,
  StructureInstance,
  WorldState,
  Wreck,
} from "../types/index";
import { dropPlatesToGround } from "../helpers/plate-store";
import { syncChassisCaps } from "./task-exec-service";
import { done, undone, type TaskReport } from "./task-report";

const SABOTAGE_DAMAGE_PCT = 25;
const SABOTAGE_TOOL_WEAR = 0.08;
const MAST_SIGHT_RINGS = 4;
const JAM_MIN = 60;

export function completeEngage(state: WorldState, agent: AgentUnit, input: EngageInput, catalogue: CatalogueData, events: DomainEvent[]): TaskReport {
  switch (input.verb) {
    case "occupy":
      return executeOccupy(state, agent);
    case "jam":
      agent.jammingUntilEpochMin = state.clock.epochMin + JAM_MIN;
      agent.jammingRadiusKm = input.radiusKm ?? 8;
      markDirtyAgent(state, agent.agentId);
      return done(`regional radio drowned out within ${String(agent.jammingRadiusKm)} km for ${String(JAM_MIN)} min`);
    case "sabotage":
      return executeSabotage(state, agent, input.targetId, catalogue, events);
    case "salvage":
      return executeSalvage(state, agent, input.targetId, catalogue, events);
  }
}

function executeOccupy(state: WorldState, agent: AgentUnit): TaskReport {
  const cell = state.cells[agent.h3Index];
  if (!cell || (cell.occupiedByUnitId !== null && cell.occupiedByUnitId !== agent.agentId)) {
    return undone("another chassis already holds this cell");
  }
  cell.occupiedByUnitId = agent.agentId;
  agent.occupyingH3 = cell.h3Index;
  markDirtyCell(state, cell.h3Index);
  markDirtyAgent(state, agent.agentId);
  return done("holding this cell: nobody else can drive through it until this chassis leaves");
}

function executeSabotage(state: WorldState, agent: AgentUnit, targetId: string, catalogue: CatalogueData, events: DomainEvent[]): TaskReport {
  const s = state.structures[targetId];
  if (!s || s.h3Index !== agent.h3Index) {
    return displaceOccupant(state, agent, targetId);
  }
  const wasLocked = s.locked;
  s.locked = false;
  s.integrityPct = clamp(s.integrityPct - SABOTAGE_DAMAGE_PCT, 0, 100);
  agent.chassis.subsystems.manipulator = clamp(agent.chassis.subsystems.manipulator - SABOTAGE_TOOL_WEAR, 0, 1);
  if (s.integrityPct < 50) {
    s.status = "FAULTED";
  }
  markDirtyAgent(state, agent.agentId);
  markDirtyStructure(state, s.structureId);
  reportSabotage(state, agent, s, isWitnessed(state, s, catalogue), events);
  return done(`${s.structureId} damaged to ${s.integrityPct.toFixed(0)}%${s.status === "FAULTED" ? ", out of service" : ""}${wasLocked ? ", its lock is broken" : ""}`);
}

/** The owner learns who it was only from a chassis or a sensor mast of its own nearby. */
function isWitnessed(state: WorldState, s: StructureInstance, catalogue: CatalogueData): boolean {
  const near = new Set(collectHexRing(state, s.h3Index, 1));
  const inMastRange = new Set(collectHexRing(state, s.h3Index, MAST_SIGHT_RINGS));
  const isMast = (other: StructureInstance): boolean => catalogue.designs[other.template]?.channels.some((c) => c.type === "SensorPrecursor") ?? false;
  return (
    Object.values(state.agents).some((u) => u.nodeId === s.ownerNodeId && u.lifecycleState !== "DESTROYED" && !u.transit && near.has(u.h3Index)) ||
    Object.values(state.structures).some((o) => o.ownerNodeId === s.ownerNodeId && o.status === "OPERATIONAL" && isMast(o) && inMastRange.has(o.h3Index))
  );
}

function reportSabotage(state: WorldState, agent: AgentUnit, s: StructureInstance, witnessed: boolean, events: DomainEvent[]): void {
  const damage = `${s.structureId} (integrity ${s.integrityPct.toFixed(0)}%)`;
  emitEvent(state, events, {
    type: "STRUCTURE_SABOTAGED",
    agentId: agent.agentId,
    ...(witnessed ? { targetAgentId: s.ownerAgentId, targetNodeId: s.ownerNodeId } : {}),
    structureId: s.structureId,
    h3Index: s.h3Index,
    summary: `${agent.callsign} sabotaged ${damage}`,
  });
  if (!witnessed) {
    emitEvent(state, events, {
      type: "STRUCTURE_TAMPERED",
      targetNodeId: s.ownerNodeId,
      structureId: s.structureId,
      h3Index: s.h3Index,
      summary: `Somebody forced ${damage} at h3:${s.h3Index}: no chassis or sensor_mast of yours was near enough to see who`,
    });
  }
}

function displaceOccupant(
  state: WorldState,
  agent: AgentUnit,
  targetId: string,
): TaskReport {
  const cell = state.cells[agent.h3Index];
  if (!cell || cell.occupiedByUnitId !== targetId) {
    return undone("the target is no longer here");
  }
  const displaced = state.agents[targetId];
  if (
    displaced?.spawnShieldUntilEpochMin !== undefined &&
    state.clock.epochMin < displaced.spawnShieldUntilEpochMin
  ) {
    return undone(`${displaced.callsign} has only just landed and stands fast`);
  }
  cell.occupiedByUnitId = null;
  if (displaced) {
    displaced.occupyingH3 = null;
    markDirtyAgent(state, displaced.agentId);
  }
  markDirtyCell(state, cell.h3Index);
  return done(`${displaced?.callsign ?? targetId} pushed off, the way is free`);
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
): TaskReport {
  if (targetId === "vault_cryo_core" || targetId === "bio_vault") {
    return stripBioVaultCryoCore(state, agent, catalogue, events);
  }
  const wreck = state.wrecks[targetId];
  if (wreck && wreck.h3Index === agent.h3Index) {
    return salvageWreck(state, agent, wreck, catalogue, events);
  }
  const disabled = state.agents[targetId];
  if (disabled && disabled.h3Index === agent.h3Index && disabled.lifecycleState === "SHUTDOWN") {
    return stripDisabledUnit(state, agent, disabled, catalogue, events);
  }
  return undone("the target is no longer here to salvage");
}

function stripDisabledUnit(state: WorldState, agent: AgentUnit, disabled: AgentUnit, catalogue: CatalogueData, events: DomainEvent[]): TaskReport {
  const load = formatLoad(disabled.inventory);
  const left = loadOrSetDown(state, agent, catalogue, disabled.inventory);
  disabled.inventory = {};
  dropPlatesToGround(state, { kind: "unit", unitId: disabled.agentId }, disabled.h3Index);
  markDirtyAgent(state, disabled.agentId);
  if (!load) {
    return undone(`${disabled.callsign} carried nothing`);
  }
  emitEvent(state, events, {
    type: "UNIT_STRIPPED",
    agentId: agent.agentId,
    targetAgentId: disabled.agentId,
    h3Index: agent.h3Index,
    summary: `${agent.callsign} emptied the rack of ${disabled.callsign}, which was shut down: ${load}`,
  });
  return done(`${load} taken from ${disabled.callsign}${leftBehindNote(left)}`);
}

function salvageWreck(
  state: WorldState,
  agent: AgentUnit,
  wreck: Wreck,
  catalogue: CatalogueData,
  events: DomainEvent[],
): TaskReport {
  const goods = { ...wreck.inventory };
  addMaterial(goods, "scrap_steel", wreck.recoverableScrapSteel);
  const setDown = loadOrSetDown(state, agent, catalogue, goods);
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
  return done(`${formatLoad(goods) || "nothing but modules"} recovered${leftBehindNote(setDown)}${left.length > 0 ? `; ${left.join(", ")} stay in the wreck, no free AUX bay` : ""}`);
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
): TaskReport {
  const cell = state.cells[agent.h3Index];
  const poi = cell?.poi;
  if (!cell || !poi || poi.type !== "bio_vault" || !poi.intactCryoCore) {
    return undone("no intact cryo-core here");
  }
  const stats = computeChassisStats(agent, catalogue);
  const killed = poi.bioSamplesRemaining ?? 0;
  poi.intactCryoCore = false;
  poi.cryoCoreStrippedAtEpochMin = state.clock.epochMin;
  poi.cryoCoreStrippedBy = agent.agentId;
  poi.necroticSamples = killed;
  poi.bioSamplesRemaining = 0;
  agent.chassis.batteryKwh = clamp(agent.chassis.batteryKwh + 4.5, 0, stats.batteryMaxKwh);
  const left = loadOrSetDown(state, agent, catalogue, { copper: 18, precision_parts: 1 });
  markDirtyCell(state, cell.h3Index);
  markDirtyAgent(state, agent.agentId);
  emitEvent(state, events, {
    type: "VAULT_STRIPPED",
    agentId: agent.agentId,
    h3Index: cell.h3Index,
    summary: `${agent.callsign} stripped Bio-Vault cryo-core (+4.5 kWh, Cu, precision_parts) — ${killed} bio_samples necrotic`,
    data: { necroticSamples: killed },
  });
  return done(`cryo-core stripped: +4.5 kWh, 18 kg copper, 1 precision_parts${leftBehindNote(left)}; ${String(killed)} samples are dead`);
}
