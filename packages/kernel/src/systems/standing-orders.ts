import { estimateJourney } from "../commands/navigation";
import { computeChassisStats } from "../helpers/chassis-math";
import { findHexPath } from "../helpers/hex-math";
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
      return rule.weatherKind !== undefined && hasActiveWeather(state, rule.weatherKind);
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
  agent.taskQueue = queued;
  agent.standingOrderFiredAtMin[rule.id] = state.clock.epochMin;
  markDirtyAgent(state, agent.agentId);
  emitEvent(state, events, {
    type: "STANDING_ORDER_EXECUTED",
    agentId: agent.agentId,
    h3Index: agent.h3Index,
    summary: `${agent.callsign} firmware executed standing order ${rule.id}`,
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
  const nextId = (): string => `so_${ruleId}_${allocateId(state, "fw")}`;
  if (action.tool === "standby") {
    const mode = action.mode ?? "sealed";
    return [makeFirmwareTask(nextId(), { tool: "standby", mode, durationMin: 60 }, "power", 60, 0.003)];
  }
  if (action.tool === "service") {
    const input = { tool: "service", targetId: action.target ?? "self", action: action.action ?? "recharge" } as const;
    return [makeFirmwareTask(nextId(), input, "manipulator", 15, 0)];
  }
  if (action.tool === "cargo") {
    const input = { tool: "cargo", op: "deposit", item: action.item ?? "all", targetId: action.target } as const;
    return [makeFirmwareTask(nextId(), input, "manipulator", 6, 0.05)];
  }
  const dest = action.target ? resolveNavTarget(state, agent, action.target) : null;
  const path = dest ? findHexPath(state, agent.h3Index, dest) : [];
  if (!dest || path.length === 0) {
    return [];
  }
  const journey = estimateJourney(state, agent.h3Index, path, computeChassisStats(agent, catalogue));
  const input = { tool: "navigate", targetH3: dest } as const;
  return [makeFirmwareTask(nextId(), input, "drive", journey.minutes, journey.kwh)];
}

function resolveNavTarget(state: WorldState, agent: AgentUnit, target: string): H3Index | null {
  if (state.cells[target]) {
    return target;
  }
  if (target === "nearest_shelter") {
    return findNearestShelter(state, agent);
  }
  return state.structures[target]?.h3Index ?? null;
}

/** Nearest by driving distance among the repair bays this chassis may actually enter. */
function findNearestShelter(state: WorldState, agent: AgentUnit): H3Index | null {
  let best: { h3: H3Index; hops: number } | null = null;
  for (const s of Object.values(state.structures)) {
    if (
      s.template !== "shelter_repair_bay" ||
      s.status !== "OPERATIONAL" ||
      !canNodeAccessStructure(agent, s)
    ) {
      continue;
    }
    const hops = s.h3Index === agent.h3Index ? 0 : findHexPath(state, agent.h3Index, s.h3Index).length;
    const reachable = hops > 0 || s.h3Index === agent.h3Index;
    if (reachable && (best === null || hops < best.hops)) {
      best = { h3: s.h3Index, hops };
    }
  }
  return best?.h3 ?? null;
}

function makeFirmwareTask(
  taskId: string,
  input: QueuedTask["input"],
  subsystem: QueuedTask["subsystem"],
  minutes: number,
  kwh: number,
): QueuedTask {
  return {
    taskId,
    input,
    subsystem,
    remainingMin: minutes,
    totalMin: minutes,
    estimatedKwh: kwh,
    spentKwh: 0,
    startedAtEpochMin: null,
  };
}
