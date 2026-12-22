import { computeChassisStats } from "../helpers/chassis-math";
import { findHexPath } from "../helpers/hex-math";
import {
  allocateId,
  emitEvent,
  hasActiveWeather,
  markDirtyAgent,
} from "../helpers/state-utils";
import type {
  AgentUnit,
  CatalogueData,
  DomainEvent,
  QueuedTask,
  StandingOrderAction,
  StandingOrderRule,
  WorldState,
} from "../types/index";

export function evaluateStandingOrders(
  state: WorldState,
  agent: AgentUnit,
  catalogue: CatalogueData,
  events: DomainEvent[],
): boolean {
  if (agent.standingOrders.length === 0) {
    return false;
  }
  const stats = computeChassisStats(agent, catalogue);
  for (const rule of agent.standingOrders) {
    if (!ruleMatches(state, agent, rule, stats.batteryPct, stats.cargoPct)) {
      continue;
    }
    applyStandingOrderRule(state, agent, rule, events);
    return true;
  }
  return false;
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

function applyStandingOrderRule(
  state: WorldState,
  agent: AgentUnit,
  rule: StandingOrderRule,
  events: DomainEvent[],
): void {
  const alreadyHandling = agent.taskQueue.some((t) => t.taskId.startsWith(`so_${rule.id}_`));
  if (alreadyHandling) {
    agent.standingOrderTriggeredThisTick = true;
    return;
  }
  const queued: QueuedTask[] = [];
  for (const action of rule.actions) {
    queued.push(...convertActionToTasks(state, agent, rule.id, action));
  }
  if (queued.length === 0) {
    return;
  }
  agent.taskQueue = queued;
  agent.standingOrderTriggeredThisTick = true;
  markDirtyAgent(state, agent.agentId);
  emitEvent(state, events, {
    type: "STANDING_ORDER_EXECUTED",
    agentId: agent.agentId,
    h3Index: agent.h3Index,
    summary: `${agent.callsign} firmware executed standing order ${rule.id}`,
    data: { ruleId: rule.id },
  });
}

function convertActionToTasks(
  state: WorldState,
  agent: AgentUnit,
  ruleId: string,
  action: StandingOrderAction,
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
  const dest = action.target ? resolveStandingNavTarget(state, agent, action.target) : null;
  if (!dest) {
    return [];
  }
  return findHexPath(state, agent.h3Index, dest).map((targetH3) =>
    makeFirmwareTask(nextId(), { tool: "navigate", targetH3 }, "drive", 24, 0.15),
  );
}

function resolveStandingNavTarget(
  state: WorldState,
  agent: AgentUnit,
  target: string,
): string | null {
  if (state.cells[target]) {
    return target;
  }
  const s = state.structures[target];
  if (s) {
    return s.h3Index;
  }
  if (target === "nearest_shelter") {
    const bay = Object.values(state.structures).find(
      (st) => st.status === "OPERATIONAL" && st.template === "shelter_repair_bay",
    );
    return bay ? bay.h3Index : null;
  }
  return agent.h3Index;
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
