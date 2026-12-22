/** Single-alarm multiplexer & self-healing alarm watchdog for `SectorDO`. */

import type { DoStorageLike } from "../cf-types.ts";
import type { SectorMode } from "./sector-types.ts";

export const SUBTICK_INTERVAL_MS = 15_000;

const DAY_MS = 86_400_000;

export function nextUtcDayMs(nowMs: number): number {
  return (Math.floor(nowMs / DAY_MS) + 1) * DAY_MS;
}

/** A sleeping sector only needs the daily uplink window; kernel timers keep it awake. */
export function computeNextAlarmMs(mode: SectorMode, nowMs: number, intervalMs: number = SUBTICK_INTERVAL_MS): number | null {
  if (mode === "UNINITIALIZED") {
    return null;
  }
  return mode === "IDLE_SLEEP" ? nextUtcDayMs(nowMs) : nowMs + Math.max(250, intervalMs);
}

export async function armNextAlarm(
  storage: DoStorageLike,
  mode: SectorMode,
  nowMs: number,
  intervalMs: number = SUBTICK_INTERVAL_MS,
): Promise<number | null> {
  const next = computeNextAlarmMs(mode, nowMs, intervalMs);
  if (next === null) {
    await storage.deleteAlarm();
    return null;
  }
  await storage.setAlarm(next);
  return next;
}

/** Belt-and-suspenders watchdog invoked on every incoming request while active. */
export async function ensureAlarmWatchdog(
  storage: DoStorageLike,
  mode: SectorMode,
  nowMs: number,
  intervalMs: number = SUBTICK_INTERVAL_MS,
): Promise<boolean> {
  if (mode !== "ACTIVE_PACING") {
    return false;
  }
  if ((await storage.getAlarm()) !== null) {
    return false;
  }
  await armNextAlarm(storage, mode, nowMs, intervalMs);
  return true;
}
