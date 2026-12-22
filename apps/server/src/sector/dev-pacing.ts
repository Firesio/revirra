/**
 * Localhost dev pacing profiles (`live` | `fast` | `realtime`) controlling DO alarm cadence,
 * in-world subtick speed, wake coalescing/re-wake timers, and realtime MCP task auto-stepping.
 */

import { stepKernel, type CatalogueData, type StepResult, type WorldState } from "@revirra/kernel";

export type DevPacingMode = "live" | "fast" | "realtime";

export interface DevPacingProfile {
  readonly mode: DevPacingMode;
  readonly alarmMs: number;
  readonly deltaRealSec: number;
  readonly wakeCoalesceMs: number;
  readonly idleRewakeMs: number;
  readonly autoStepOnMcp: boolean;
}

export const PACING_PROFILES: Readonly<Record<DevPacingMode, DevPacingProfile>> = {
  live: {
    mode: "live",
    alarmMs: 15_000,
    deltaRealSec: 15,
    wakeCoalesceMs: 25_000,
    idleRewakeMs: 90_000,
    autoStepOnMcp: false,
  },
  fast: {
    mode: "fast",
    alarmMs: 2_000,
    deltaRealSec: 75,
    wakeCoalesceMs: 4_000,
    idleRewakeMs: 12_000,
    autoStepOnMcp: false,
  },
  realtime: {
    mode: "realtime",
    alarmMs: 1_000,
    deltaRealSec: 150,
    wakeCoalesceMs: 1_500,
    idleRewakeMs: 4_000,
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

export function applyPacingToWorldState(state: WorldState, mode: DevPacingMode | null): void {
  const profile = getDevPacingProfile(mode);
  if (!profile) {
    delete state.pacingOverrides;
    return;
  }
  state.pacingOverrides = {
    wakeCoalesceMs: profile.wakeCoalesceMs,
    idleRewakeMs: profile.idleRewakeMs,
  };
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
  let current = state;
  let last: StepResult | null = null;
  let nextMs = nowMs;
  for (let i = 0; i < 6; i += 1) {
    nextMs += profile.alarmMs;
    last = stepKernel(
      current,
      { type: "SUBTICK", nowMs: nextMs, deltaRealSec: profile.deltaRealSec },
      catalogue,
    );
    current = last.state;
    const agent = current.agents[unitId];
    if (!agent || agent.taskQueue.length === 0 || agent.pendingEvents.length > 0) {
      break;
    }
  }
  return last;
}
