/** Single-alarm multiplexer & self-healing alarm watchdog for `SectorDO`. */

import type { DoStorageLike } from "../cf-types.ts";
import type { SectorMode, SectorTimerRecord } from "./kernel-port.ts";

export const SUBTICK_INTERVAL_MS = 5_000;

export function computeNextAlarmMs(
  mode: SectorMode,
  nowMs: number,
  timers: Iterable<SectorTimerRecord>,
  intervalMs: number = SUBTICK_INTERVAL_MS,
): number | null {
  if (mode === "UNINITIALIZED" || mode === "SEALED") {
    return null;
  }
  let earliestTimer: number | null = null;
  for (const timer of timers) {
    if (earliestTimer === null || timer.due_ms < earliestTimer) {
      earliestTimer = timer.due_ms;
    }
  }
  if (mode === "IDLE_SLEEP") {
    return earliestTimer;
  }
  const nextSubtick = nowMs + Math.max(250, intervalMs);
  return earliestTimer !== null ? Math.min(nextSubtick, earliestTimer) : nextSubtick;
}

export async function armNextAlarm(
  storage: DoStorageLike,
  mode: SectorMode,
  nowMs: number,
  timers: Iterable<SectorTimerRecord>,
  intervalMs: number = SUBTICK_INTERVAL_MS,
): Promise<number | null> {
  const next = computeNextAlarmMs(mode, nowMs, timers, intervalMs);
  if (next === null) {
    await storage.deleteAlarm();
    return null;
  }
  await storage.setAlarm(next);
  return next;
}

/** Belt-and-suspenders watchdog invoked on every incoming request/WS frame while active. */
export async function ensureAlarmWatchdog(
  storage: DoStorageLike,
  mode: SectorMode,
  nowMs: number,
  timers: Iterable<SectorTimerRecord>,
  intervalMs: number = SUBTICK_INTERVAL_MS,
): Promise<boolean> {
  if (mode !== "ACTIVE_PACING") {
    return false;
  }
  const current = await storage.getAlarm();
  if (current !== null) {
    return false;
  }
  await armNextAlarm(storage, mode, nowMs, timers, intervalMs);
  return true;
}
