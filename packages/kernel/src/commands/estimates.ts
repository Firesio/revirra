/** How long a piece of work takes and what it costs, told when it is ordered and again when it starts. */

import { findUnfinished } from "../guards/bom-and-power";
import { computeChassisStats, type EffectiveChassisStats } from "../helpers/chassis-math";
import { findHexPath } from "../helpers/hex-math";
import type { AgentUnit, CatalogueData, Class2ToolInput, WorldState } from "../types/index";
import { POD_DESCENT_MIN } from "./lift";
import { estimateJourney, estimateLeg, type EffortEstimate } from "./navigation";
import { CHARGE_CYCLE_MIN, minutesToCharge } from "./task-exec-charge";
import { diggableKg } from "./task-exec-extract";

/** Forcing somebody else's steel costs more than any honest work. */
const ENGAGE_KWH = { occupy: 0.3, jam: 0.55, sabotage: 1.2, salvage: 0.3 } as const;
const DEFAULT_STANDBY_MIN = 60;

export function estimateTask(state: WorldState, agent: AgentUnit, input: Class2ToolInput, catalogue: CatalogueData): EffortEstimate {
  const stats = computeChassisStats(agent, catalogue);
  switch (input.tool) {
    case "navigate":
      return estimateJourney(state, agent.h3Index, findHexPath(state, agent.h3Index, input.targetH3, agent.agentId), stats);
    case "lift":
      return { minutes: POD_DESCENT_MIN, kwh: 0.2 };
    case "extract":
      return estimateDig(diggableKg(state, agent, input, catalogue), input.mode === "strip", stats);
    case "build":
      return estimateBuild(state, agent, input.template, catalogue, stats);
    case "standby":
      return { minutes: Math.max(3, input.durationMin ?? DEFAULT_STANDBY_MIN), kwh: 0 };
    case "give":
    case "cargo":
      return { minutes: 6, kwh: 0.08 };
    case "scavenge":
      return { minutes: Math.max(6, Math.round(12 / stats.extractSpeedMult)), kwh: 0.3 };
    case "dismantle":
      return { minutes: 15, kwh: 0.35 };
    case "service":
      return estimateService(state, agent, input, catalogue, stats);
    case "engage":
      return { minutes: 15, kwh: ENGAGE_KWH[input.verb] };
    case "inscribe":
      return { minutes: 6, kwh: 0.05 };
    case "move_plate":
      return { minutes: 3, kwh: 0.01 };
  }
}

function estimateBuild(state: WorldState, agent: AgentUnit, template: string, catalogue: CatalogueData, stats: EffectiveChassisStats): EffortEstimate {
  const shell = findUnfinished(state, agent, template);
  const left = shell ? 1 - shell.buildProgressMin / Math.max(1, shell.buildTotalMin) : 1;
  const designMin = catalogue.designs[template]?.buildMinutes ?? 30;
  const minutes = Math.max(6, Math.round((designMin * left * 0.45) / stats.buildSpeedMult));
  return { minutes, kwh: Number(((minutes / 60) * 1.1).toFixed(3)) };
}

function estimateService(
  state: WorldState,
  agent: AgentUnit,
  input: Extract<Class2ToolInput, { tool: "service" }>,
  catalogue: CatalogueData,
  stats: EffectiveChassisStats,
): EffortEstimate {
  if (input.action === "tow" && input.targetH3) {
    const base = estimateLeg(state, agent.h3Index, input.targetH3, stats);
    return { minutes: Math.max(6, Math.round(base.minutes * 1.4)), kwh: Number((base.kwh * 1.4).toFixed(3)) };
  }
  if (input.action === "recharge") {
    return { minutes: input.targetId === "self" ? minutesToCharge(state, agent, catalogue) : CHARGE_CYCLE_MIN, kwh: 0 };
  }
  if (input.action === "upgrade") {
    return { minutes: 18, kwh: 0.5 };
  }
  return { minutes: input.action === "retrofit" ? 15 : 9, kwh: 0.2 };
}

/** Strip work is twice as fast for the same energy; what it saves in time it wastes in the ground. */
function estimateDig(targetKg: number, isStrip: boolean, stats: EffectiveChassisStats): EffortEstimate {
  const kg = Math.max(1, targetKg);
  return {
    minutes: Math.max(6, Math.round((kg * 0.25) / (stats.extractSpeedMult * (isStrip ? 2 : 1)))),
    kwh: Number(((kg * 0.018) / stats.extractSpeedMult).toFixed(3)),
  };
}
