import type { HexChannelAccumulator } from "../channels/index";
import {
  advanceBuildTask,
  applyStandbyStart,
  completeCargo,
  completeDismantle,
  completeEngage,
  completeEscrow,
  completeExtract,
  completeGive,
  completeInscribe,
  completeMovePlate,
  completeScavenge,
  completeService,
  finishLeg,
  releaseOccupation,
  startQueuedTask,
} from "../commands/index";
import { isEscrowOp } from "../guards/index";
import { computeChassisStats } from "../helpers/chassis-math";
import {
  allocateId,
  clamp,
  emitEvent,
  hasActiveWeather,
  markDirtyAgent,
  markDirtyCell,
} from "../helpers/state-utils";
import { nextChance } from "../prng";
import type {
  AgentUnit,
  CargoInput,
  CatalogueData,
  DomainEvent,
  H3Index,
  QueuedTask,
  RetrofitId,
  WorldState,
  Wreck,
} from "../types/index";
import { applyShelterAutoMaintenance, maybeEmitNodeSosBeacon } from "./node-support";
import { dropPlatesToGround } from "../helpers/plate-store";
import { restartIfCharged } from "../helpers/unit-power";
import { findNodeBestShelterTier } from "./eqa-milestones";
import { evaluateStandingOrders } from "./standing-orders";
import { sealUnlinkedWhenIdle } from "./uplink";

export const FOUNDRY_REBUILD_COOLDOWN_MS = 60 * 60 * 1000;
/** Roughly a thousand working steps from new to needing a service. */
const WEAR_PER_STEP = 0.0015;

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
  const storm = hasActiveWeather(state, "acid_dust_front");
  const shelterFactor = pool?.stormProtectionFactor ?? 0;
  const sealed = agent.lifecycleState === "SEALED_STANDBY" || agent.standbyMode === "sealed";
  const shielded = agent.spawnShieldUntilEpochMin !== undefined && state.clock.epochMin < agent.spawnShieldUntilEpochMin;

  const dark = agent.lifecycleState === "SHUTDOWN";
  const baseIdleKw = dark ? 0 : sealed ? 0.003 : 0.025;
  const purgeKw = storm && !sealed && !dark ? 0.06 * stats.stormPurgeMult * greenMult.purge * (1 - shelterFactor) : 0;
  const solarKw = computeChassisSolarKw(state, agent, stats.solarPeakW);
  agent.chassis.batteryKwh = clamp(agent.chassis.batteryKwh + (solarKw - baseIdleKw - purgeKw) * dtHours, 0, stats.batteryMaxKwh);
  if (storm && !sealed && !shielded && shelterFactor < 0.85) {
    const hullWear = 1.6 * dtHours * stats.stormWearMult * greenMult.wear * (1 - shelterFactor);
    agent.chassis.hullPct = clamp(agent.chassis.hullPct - hullWear, 0, 100);
  }
  applyShelterAutoMaintenance(state, agent, dtHours, stats.batteryMaxKwh);
  restartIfCharged(state, agent, events);
  if (agent.chassis.batteryKwh <= 0 && agent.lifecycleState !== "SHUTDOWN") {
    enterShutdownWithSos(state, agent, nowMs, events);
  }
  markDirtyAgent(state, agent.agentId);
}

function enterShutdownWithSos(
  state: WorldState,
  agent: AgentUnit,
  nowMs: number,
  events: DomainEvent[],
): void {
  agent.lifecycleState = "SHUTDOWN";
  agent.taskQueue = [];
  emitEvent(state, events, {
    type: "UNIT_SHUTDOWN",
    agentId: agent.agentId,
    h3Index: agent.h3Index,
    summary: `${agent.callsign} entered SHUTDOWN at 0% battery`,
  });
  maybeEmitNodeSosBeacon(state, agent, 0, nowMs, "SHUTDOWN (0% battery)", events);
}

function computeChassisSolarKw(
  state: WorldState,
  agent: AgentUnit,
  solarPeakW: number,
): number {
  const cell = state.cells[agent.h3Index];
  if (!cell) {
    return 0;
  }
  const daylight = Math.max(0, Math.sin((state.clock.solarAngleDeg * Math.PI) / 180));
  const stormMult = hasActiveWeather(state, "acid_dust_front") ? 0.12 : 1.0;
  const cleanAirBonus = cell.revivalMetrics.airPurity >= 0.7 ? 1.25 : 1.0;
  return (solarPeakW / 1000) * cell.sunlightIndex * daylight * stormMult * cleanAirBonus;
}

function advanceActiveTask(
  state: WorldState,
  agent: AgentUnit,
  stepMin: number,
  catalogue: CatalogueData,
  events: DomainEvent[],
): void {
  const task = agent.taskQueue[0];
  if (!task) {
    return;
  }
  if (task.startedAtEpochMin === null) {
    if (!startQueuedTask(state, agent, task, catalogue, events)) {
      agent.taskQueue.shift();
      return;
    }
    applyStandbyStart(state, agent, task);
  }
  const workMin = Math.min(stepMin, task.remainingMin);
  const stepKwh = (task.estimatedKwh / Math.max(task.totalMin, 1)) * workMin;
  agent.chassis.batteryKwh = Math.max(0, agent.chassis.batteryKwh - stepKwh);
  task.spentKwh += stepKwh;
  task.remainingMin = Math.max(0, task.remainingMin - workMin);

  if (task.input.tool === "build") {
    advanceBuildTask(state, agent, task, workMin, events);
  }
  const faulted = rollSubsystemWearAndFault(state, agent, task, catalogue, events);
  if (faulted) {
    agent.taskQueue.shift();
    return;
  }
  if (task.remainingMin <= 0) {
    settleFinishedWork(state, agent, task, catalogue, events);
  }
}

function rollSubsystemWearAndFault(
  state: WorldState,
  agent: AgentUnit,
  task: QueuedTask,
  catalogue: CatalogueData,
  events: DomainEvent[],
): boolean {
  if (task.input.tool === "standby") {
    return false;
  }
  const stats = computeChassisStats(agent, catalogue);
  const wearMult = task.subsystem === "manipulator" ? stats.extractWearMult : 1.0;
  const wear = WEAR_PER_STEP * wearMult;
  agent.chassis.subsystems[task.subsystem] = clamp(
    agent.chassis.subsystems[task.subsystem] - wear,
    0,
    1,
  );
  const health = agent.chassis.subsystems[task.subsystem];
  if (health >= 0.35) {
    return false;
  }
  const roll = nextChance(state.rngState, (0.35 - health) * 0.25);
  state.rngState = roll.nextState;
  if (roll.value) {
    emitEvent(state, events, {
      type: "TASK_INTERRUPTED",
      agentId: agent.agentId,
      h3Index: agent.h3Index,
      summary: `[EVT #${task.taskId}] ${task.subsystem} wear fault interrupted ${task.input.tool}`,
    });
    return true;
  }
  return false;
}

/** A drive leaves the queue only at its destination or where the way ends. */
function settleFinishedWork(
  state: WorldState,
  agent: AgentUnit,
  task: QueuedTask,
  catalogue: CatalogueData,
  events: DomainEvent[],
): void {
  if (task.input.tool === "navigate") {
    const outcome = finishLeg(state, agent, task, task.input, catalogue, events);
    if (outcome !== "arrived") {
      if (outcome === "blocked") agent.taskQueue.shift();
      return;
    }
  }
  agent.taskQueue.shift();
  finalizeTask(state, agent, task, catalogue, events);
}

function finalizeTask(
  state: WorldState,
  agent: AgentUnit,
  task: QueuedTask,
  catalogue: CatalogueData,
  events: DomainEvent[],
): void {
  dispatchTaskCompletion(state, agent, task.input, catalogue, events);
  emitEvent(state, events, {
    type: "TASK_COMPLETED",
    agentId: agent.agentId,
    h3Index: agent.h3Index,
    summary: `[CMD_DONE #${task.taskId}] ${task.input.tool} complete`,
  });
}

function dispatchTaskCompletion(
  state: WorldState,
  agent: AgentUnit,
  input: QueuedTask["input"],
  catalogue: CatalogueData,
  events: DomainEvent[],
): void {
  switch (input.tool) {
    case "extract":
      return completeExtract(state, agent, input, catalogue, events);
    case "scavenge":
      return completeScavenge(state, agent, events);
    case "cargo":
      return completeCargoOrEscrow(state, agent, input, events);
    case "dismantle":
      return completeDismantle(state, agent, input.structureId, events);
    case "service":
      return completeService(state, agent, input, catalogue, events);
    case "give":
      return completeGive(state, agent, input, events);
    case "engage":
      return completeEngage(state, agent, input, catalogue, events);
    case "standby":
      return finishStandby(agent);
    case "inscribe":
      return completeInscribe(state, agent, input, events);
    case "move_plate":
      return completeMovePlate(state, agent, input, events);
    case "build":
    case "navigate":
      return;
  }
}

function completeCargoOrEscrow(
  state: WorldState,
  agent: AgentUnit,
  input: CargoInput,
  events: DomainEvent[],
): void {
  if (isEscrowOp(input.op)) {
    completeEscrow(state, agent, input, events);
  } else {
    completeCargo(state, agent, input, events);
  }
}

function finishStandby(agent: AgentUnit): void {
  agent.standbyMode = "none";
  agent.standbyUntilEpochMin = null;
  if (agent.lifecycleState === "SEALED_STANDBY" && !agent.uplinkLost) {
    agent.lifecycleState = "ACTIVE";
  }
}

function checkPowerAndHullThresholds(
  state: WorldState,
  agent: AgentUnit,
  nowMs: number,
  catalogue: CatalogueData,
  events: DomainEvent[],
): void {
  const stats = computeChassisStats(agent, catalogue);
  if (stats.batteryPct < 10 && agent.lifecycleState !== "SHUTDOWN") {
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
