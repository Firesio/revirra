import { estimateTask } from "../commands/estimates";
import { describeQueue, settlePartialWork } from "../commands/task-partial";
import { getToolMeta } from "../guards/pipeline";
import { computeChassisStats } from "../helpers/chassis-math";
import { MAX_DRIVE_KM, haversineKm } from "../helpers/hex-math";
import { formatStandingRule } from "../commands/standing-rule";
import { endStandby } from "../helpers/unit-power";
import {
  allocateId,
  canNodeAccessStructure,
  emitEvent,
  hasActiveWeather,
  markDirtyAgent,
} from "../helpers/state-utils";
import type {
  AgentUnit,
  CatalogueData,
  Class2ToolInput,
  DomainEvent,
  H3Index,
  QueuedTask,
  StandingOrderAction,
  StandingOrderRule,
  WorldState,
} from "../types/index";

/** While its condition keeps holding, a rule may act again only after this long. */
const REFIRE_AFTER_MIN = 60;

export function evaluateStandingOrders(
  state: WorldState,
  agent: AgentUnit,
  catalogue: CatalogueData,
  events: DomainEvent[],
): void {
  const stats = computeChassisStats(agent, catalogue);
  for (const rule of agent.standingOrders) {
    if (!ruleMatches(state, agent, rule, stats.batteryPct, stats.cargoPct)) {
      delete agent.standingOrderFiredAtMin[rule.id];
      continue;
    }
    if (agent.taskQueue.some((t) => t.taskId.startsWith(`so_${rule.id}_`))) {
      return;
    }
    if (mayFire(state, agent, rule) && fireRule(state, agent, rule, catalogue, events)) {
      return;
    }
  }
}

function mayFire(state: WorldState, agent: AgentUnit, rule: StandingOrderRule): boolean {
  const last = agent.standingOrderFiredAtMin[rule.id];
  return last === undefined || state.clock.epochMin - last >= REFIRE_AFTER_MIN;
}

function ruleMatches(
  state: WorldState,
  agent: AgentUnit,
  rule: StandingOrderRule,
  batteryPct: number,
  cargoPct: number,
): boolean {
  switch (rule.condition) {
    case "battery_below":
      return batteryPct < (rule.threshold ?? 20);
    case "cargo_pct_gte":
      return cargoPct >= (rule.threshold ?? 95);
    case "hull_below":
      return agent.chassis.hullPct < (rule.threshold ?? 40);
    case "uplink_lost":
      return agent.uplinkLost;
    case "weather_is":
      return rule.weatherKind !== undefined && hasActiveWeather(state, rule.weatherKind, state.cells[agent.h3Index]);
  }
}

/** Returns false when there is nothing left to do, so the next rule gets its chance. */
function fireRule(
  state: WorldState,
  agent: AgentUnit,
  rule: StandingOrderRule,
  catalogue: CatalogueData,
  events: DomainEvent[],
): boolean {
  const queued = rule.actions.flatMap((action) => planAction(state, agent, rule.id, action, catalogue));
  if (queued.length === 0) {
    return false;
  }
  const [running] = agent.taskQueue;
  const kept = running ? settlePartialWork(state, agent, running, catalogue) : "";
  const lost = describeQueue(" · work dropped: ", agent.taskQueue);
  endStandby(agent);
  agent.taskQueue = queued;
  agent.standingOrderFiredAtMin[rule.id] = state.clock.epochMin;
  markDirtyAgent(state, agent.agentId);
  emitEvent(state, events, {
    type: "STANDING_ORDER_EXECUTED",
    agentId: agent.agentId,
    h3Index: agent.h3Index,
    summary: `${agent.callsign} firmware took over with standing order ${formatStandingRule(rule)}${lost}${kept ? ` (${kept})` : ""}`,
    data: { ruleId: rule.id },
  });
  return true;
}

function planAction(
  state: WorldState,
  agent: AgentUnit,
  ruleId: string,
  action: StandingOrderAction,
  catalogue: CatalogueData,
): QueuedTask[] {
  const input = readAction(state, agent, action);
  if (!input || (input.tool === "navigate" && input.targetH3 === agent.h3Index)) {
    return [];
  }
  const effort = estimateTask(state, agent, input, catalogue);
  return [{
    taskId: `so_${ruleId}_${allocateId(state, "fw")}`,
    input,
    subsystem: getToolMeta(input.tool).subsystem ?? "manipulator",
    remainingMin: effort.minutes,
    totalMin: effort.minutes,
    estimatedKwh: effort.kwh,
    spentKwh: 0,
    startedAtEpochMin: null,
  }];
}

function readAction(state: WorldState, agent: AgentUnit, action: StandingOrderAction): Class2ToolInput | null {
  switch (action.tool) {
    case "standby":
      return { tool: "standby", mode: action.mode ?? "sealed", durationMin: 60 };
    case "service":
      return { tool: "service", targetId: action.target ?? "self", action: action.action ?? "recharge" };
    case "cargo":
      return { tool: "cargo", op: "deposit", item: action.item ?? "all", targetId: action.target };
    default: {
      const targetH3 = action.target ? resolveNavTarget(state, agent, action.target) : null;
      return targetH3 ? { tool: "navigate", targetH3 } : null;
    }
  }
}

function resolveNavTarget(state: WorldState, agent: AgentUnit, target: string): H3Index | null {
  if (target === "nearest_shelter") {
    return findNearestShelter(state, agent);
  }
  return target.startsWith("str_") ? (state.structures[target]?.h3Index ?? null) : target;
}

/** Nearest in a straight line among the repair bays this chassis may enter and can drive to in one order. */
function findNearestShelter(state: WorldState, agent: AgentUnit): H3Index | null {
  const from = state.cells[agent.h3Index];
  let best: { h3: H3Index; km: number } | null = null;
  for (const s of Object.values(state.structures)) {
    const cell = state.cells[s.h3Index];
    if (!from || !cell || s.template !== "shelter_repair_bay" || s.status !== "OPERATIONAL" || !canNodeAccessStructure(agent, s)) continue;
    const km = haversineKm(from.lat, from.lon, cell.lat, cell.lon);
    if (km <= MAX_DRIVE_KM && (best === null || km < best.km)) {
      best = { h3: s.h3Index, km };
    }
  }
  return best?.h3 ?? null;
}
