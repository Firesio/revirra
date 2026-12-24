import { advanceTransit } from "../commands/lift";
import type { HexChannelAccumulator } from "../channels/index";
import { describeQueue, releaseOccupation, settlePartialWork } from "../commands/index";
import { dustLeftAt } from "../helpers/air-filter";
import { computeChassisStats } from "../helpers/chassis-math";
import { computeChassisSolarKw } from "../helpers/skin-power";
import {
  allocateId,
  clamp,
  emitEvent,
  hasActiveWeather,
  markDirtyAgent,
  markDirtyCell,
} from "../helpers/state-utils";
import type {
  AgentUnit,
  CatalogueData,
  DomainEvent,
  H3Index,
  RetrofitId,
  WorldState,
  Wreck,
} from "../types/index";
import { applyShelterAutoMaintenance, callFromTheDark, maybeEmitNodeSosBeacon } from "./node-support";
import { dropPlatesToGround } from "../helpers/plate-store";
import { takeShelter } from "../helpers/shelter";
import { exposeToFog, isClosed } from "./acid-fog";
import { restartIfCharged } from "../helpers/unit-power";
import { findNodeBestShelterTier } from "./eqa-milestones";
import { evaluateStandingOrders } from "./standing-orders";
import { advanceActiveTask } from "./task-runner";
import { sealUnlinkedWhenIdle } from "./uplink";

export const FOUNDRY_REBUILD_COOLDOWN_MS = 60 * 60 * 1000;

export function runChassisTaskAndFirmwareSystem(
  state: WorldState,
  stepMin: number,
  nowMs: number,
  hexPools: Readonly<Record<H3Index, HexChannelAccumulator>>,
  catalogue: CatalogueData,
  events: DomainEvent[],
): void {
  const dtHours = stepMin / 60;
  for (const agent of Object.values(state.agents)) {
    if (agent.lifecycleState === "DESTROYED") {
      continue;
    }
    if (agent.transit) {
      advanceTransit(state, agent, events);
      continue;
    }
    const pool = hexPools[agent.h3Index];
    applyIdleAndSolarPower(state, agent, dtHours, nowMs, pool, catalogue, events);
    if (agent.lifecycleState === "ACTIVE") {
      evaluateStandingOrders(state, agent, catalogue, events);
    }
    advanceActiveTask(state, agent, stepMin, catalogue, events);
    sealUnlinkedWhenIdle(state, agent, events);
    checkPowerAndHullThresholds(state, agent, nowMs, catalogue, events);
  }
}

function applyIdleAndSolarPower(
  state: WorldState,
  agent: AgentUnit,
  dtHours: number,
  nowMs: number,
  pool: HexChannelAccumulator | undefined,
  catalogue: CatalogueData,
  events: DomainEvent[],
): void {
  const stats = computeChassisStats(agent, catalogue);
  const cell = state.cells[agent.h3Index];
  const greenMult = cell?.isGreenHex ? { wear: 0.4, purge: 0.5 } : { wear: 1.0, purge: 1.0 };
  const storm = hasActiveWeather(state, "acid_dust_front", cell);
  const dust = dustLeftAt(cell);
  const shelter = takeShelter(state, agent, catalogue);
  const shelterFactor = shelter ? (pool?.shelterFactors[shelter.structureId] ?? 0) : 0;
  const sealed = isClosed(agent);
  const shielded = agent.spawnShieldUntilEpochMin !== undefined && state.clock.epochMin < agent.spawnShieldUntilEpochMin;

  const dark = agent.lifecycleState === "SHUTDOWN";
  const baseIdleKw = dark ? 0 : sealed ? catalogue.power.sealedKw : catalogue.power.idleKw;
  const purgeKw = storm && !sealed && !dark ? 0.06 * stats.stormPurgeMult * greenMult.purge * (1 - shelterFactor) * dust : 0;
  const solarKw = dark ? 0 : computeChassisSolarKw(state, agent, stats.solarPeakW, catalogue);
  agent.chassis.batteryKwh = clamp(agent.chassis.batteryKwh + (solarKw - baseIdleKw - purgeKw) * dtHours, 0, stats.batteryMaxKwh);
  if (!shielded) exposeToFog(state, agent, dtHours, shelterFactor, catalogue, events);
  if (storm && !shielded && shelterFactor < 0.85) {
    const hullWear = 1.6 * dtHours * (sealed ? catalogue.fog.sealedFactor : 1) * stats.stormWearMult * greenMult.wear * (1 - shelterFactor) * dust;
    agent.chassis.hullPct = clamp(agent.chassis.hullPct - hullWear, 0, 100);
  }
  applyShelterAutoMaintenance(state, agent, dtHours, stats.batteryMaxKwh, catalogue);
  restartIfCharged(state, agent, catalogue, events);
  if (agent.chassis.batteryKwh <= 0 && agent.lifecycleState !== "SHUTDOWN") {
    enterShutdownWithSos(state, agent, nowMs, catalogue, events);
  }
  markDirtyAgent(state, agent.agentId);
}

function enterShutdownWithSos(
  state: WorldState,
  agent: AgentUnit,
  nowMs: number,
  catalogue: CatalogueData,
  events: DomainEvent[],
): void {
  const [running] = agent.taskQueue;
  const kept = running ? settlePartialWork(state, agent, running, catalogue) : "";
  const lost = describeQueue(" · work dropped: ", agent.taskQueue);
  agent.lifecycleState = "SHUTDOWN";
  agent.taskQueue = [];
  emitEvent(state, events, {
    type: "UNIT_SHUTDOWN",
    agentId: agent.agentId,
    h3Index: agent.h3Index,
    summary: `${agent.callsign} shut down at 0% battery${lost}${kept ? ` (${kept})` : ""}`,
  });
  delete agent.lastSosEpochMin;
  callFromTheDark(state, agent, nowMs, catalogue, events);
}

function checkPowerAndHullThresholds(
  state: WorldState,
  agent: AgentUnit,
  nowMs: number,
  catalogue: CatalogueData,
  events: DomainEvent[],
): void {
  const stats = computeChassisStats(agent, catalogue);
  if (agent.lifecycleState === "SHUTDOWN") {
    callFromTheDark(state, agent, nowMs, catalogue, events);
  } else if (stats.batteryPct < 10) {
    maybeEmitNodeSosBeacon(state, agent, stats.batteryPct, nowMs, "LOW BATTERY (<10%)", events);
  }
  if (agent.chassis.hullPct <= 0) {
    destroyChassisToWreck(state, agent, nowMs, events);
  }
}

export function destroyChassisToWreck(
  state: WorldState,
  agent: AgentUnit,
  nowMs: number,
  events: DomainEvent[],
): void {
  const wreck = buildWreckRecord(state, agent);
  state.wrecks[wreck.wreckId] = wreck;
  releaseOccupation(state, agent);
  dropPlatesToGround(state, { kind: "unit", unitId: agent.agentId }, agent.h3Index);
  agent.lifecycleState = "DESTROYED";
  agent.inventory = {};
  agent.auxRetrofits = [null, null];
  agent.taskQueue = [];
  const shelterTier = findNodeBestShelterTier(state, agent.nodeId);
  const cooldownMult = shelterTier === 3 ? 0.4 : shelterTier === 2 ? 0.65 : 1.0;
  const cooldownMs = Math.round(FOUNDRY_REBUILD_COOLDOWN_MS * cooldownMult);
  state.timers.push({
    timerId: allocateId(state, "tmr"),
    kind: "FOUNDRY_REBUILD",
    dueRealMs: nowMs + cooldownMs,
    agentId: agent.agentId,
  });
  markDirtyAgent(state, agent.agentId);
  markDirtyCell(state, agent.h3Index);
  emitEvent(state, events, {
    type: "WRECK_CREATED",
    agentId: agent.agentId,
    h3Index: agent.h3Index,
    summary: `${agent.callsign} (${agent.serialNumber}) hull collapsed at h3:${agent.h3Index} — WRECK ${wreck.wreckId} left on surface`,
    data: { wreckId: wreck.wreckId },
  });
}

function buildWreckRecord(state: WorldState, agent: AgentUnit): Wreck {
  const mounted: RetrofitId[] = [];
  for (const mod of agent.auxRetrofits) {
    if (mod !== null) {
      mounted.push(mod);
    }
  }
  return {
    wreckId: allocateId(state, "wrk"),
    formerSerial: agent.serialNumber,
    formerCallsign: agent.callsign,
    formerAgentId: agent.agentId,
    h3Index: agent.h3Index,
    createdAtEpochMin: state.clock.epochMin,
    recoverableScrapSteel: 220,
    inventory: { ...agent.inventory },
    auxRetrofits: mounted,
  };
}
