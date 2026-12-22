/**
 * Localhost dev pacing profiles (`live` | `fast` | `realtime`) controlling DO alarm cadence,
 * in-world subtick speed and realtime MCP task auto-stepping.
 */

import { stepKernel, type CatalogueData, type StepResult, type WorldState } from "@revirra/kernel";

export type DevPacingMode = "live" | "fast" | "realtime";

export interface DevPacingProfile {
  readonly mode: DevPacingMode;
  readonly alarmMs: number;
  readonly deltaRealSec: number;
  readonly autoStepOnMcp: boolean;
}

export const PACING_PROFILES: Readonly<Record<DevPacingMode, DevPacingProfile>> = {
  live: {
    mode: "live",
    alarmMs: 15_000,
    deltaRealSec: 15,
    autoStepOnMcp: false,
  },
  fast: {
    mode: "fast",
    alarmMs: 2_000,
    deltaRealSec: 75,
    autoStepOnMcp: false,
  },
  realtime: {
    mode: "realtime",
    alarmMs: 1_000,
    deltaRealSec: 150,
    autoStepOnMcp: true,
  },
};

export function parseDevPacingMode(raw: unknown): DevPacingMode | null {
  if (raw === "live" || raw === "fast" || raw === "realtime") {
    return raw;
  }
  return null;
}

export function getDevPacingProfile(mode: DevPacingMode | null): DevPacingProfile | null {
  return mode ? PACING_PROFILES[mode] : null;
}

/**
 * In `realtime` dev mode, auto-advance queued tasks immediately inside localhost MCP calls
 * so external coding agents observe progress and completion without waiting for alarms.
 */
export function stepRealtimeMcpTask(
  state: WorldState,
  unitId: string,
  catalogue: CatalogueData,
  nowMs: number,
  profile: DevPacingProfile,
): StepResult | null {
  if (!profile.autoStepOnMcp) {
    return null;
  }
  const initialAgent = state.agents[unitId];
  if (!initialAgent || initialAgent.taskQueue.length === 0) {
    return null;
  }
  const steps: StepResult[] = [];
  let current = state;
  let nextMs = nowMs;
  for (let i = 0; i < 6; i += 1) {
    nextMs += profile.alarmMs;
    const step = stepKernel(current, { type: "SUBTICK", nowMs: nextMs, deltaRealSec: profile.deltaRealSec }, catalogue);
    steps.push(step);
    current = step.state;
    const agent = current.agents[unitId];
    if (!agent || agent.taskQueue.length === 0 || agent.pendingEvents.length > 0) {
      break;
    }
  }
  return foldSteps(steps);
}

function foldSteps(steps: readonly StepResult[]): StepResult | null {
  const last = steps.at(-1);
  if (!last) return null;
  last.state.dirtyCells = [...new Set(steps.flatMap((s) => s.state.dirtyCells))];
  last.state.dirtyAgents = [...new Set(steps.flatMap((s) => s.state.dirtyAgents))];
  last.state.dirtyStructures = [...new Set(steps.flatMap((s) => s.state.dirtyStructures))];
  return { ...last, events: steps.flatMap((s) => s.events), wakes: steps.flatMap((s) => s.wakes) };
}
