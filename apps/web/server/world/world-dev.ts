/** Localhost world controls (time, weather, pacing). The gateway never forwards them in production. */

import type { DevEvent } from "@revirra/contract";
import { SUBTICK_INTERVAL_MS, armNextAlarm } from "./alarm-mux.ts";
import { parseDevPacingMode, type DevPacingMode } from "./dev-pacing.ts";
import type { WorldHost } from "./world-orders.ts";

export async function advanceWorld(host: WorldHost, count: number): Promise<{ ok: true; subtick: number; epoch_iso: string }> {
  await host.wake();
  for (let i = 0; i < Math.max(1, Math.min(200, Math.floor(count))); i += 1) {
    await host.cover([]);
    host.kernel.stepSubtick(host.nowMs + i * SUBTICK_INTERVAL_MS);
  }
  await host.commit();
  await host.publish();
  return { ok: true, subtick: host.kernel.state.clock.subtickCount, epoch_iso: host.kernel.epochIso };
}

export async function raiseWorldEvent(host: WorldHost, event: DevEvent): Promise<{ ok: true; subtick: number } | { ok: false; error: "invalid_event" }> {
  await host.wake();
  if (!host.kernel.triggerWorldEvent(event, host.nowMs)) return { ok: false, error: "invalid_event" };
  await host.commit();
  await host.publish();
  return { ok: true, subtick: host.kernel.state.clock.subtickCount };
}

type PacingReply = { ok: true; pacing: DevPacingMode; alarm_interval_ms: number } | { ok: false; error: "invalid_pacing_mode" };

export async function changePacing(host: WorldHost, storage: DurableObjectStorage, requested: string): Promise<PacingReply> {
  const mode = parseDevPacingMode(requested);
  if (!mode) return { ok: false, error: "invalid_pacing_mode" };
  host.kernel.setDevPacing(mode);
  await host.wake();
  await host.commit();
  const alarmIntervalMs = host.kernel.getAlarmIntervalMs();
  await armNextAlarm(storage, "ACTIVE_PACING", host.nowMs, alarmIntervalMs);
  return { ok: true, pacing: mode, alarm_interval_ms: alarmIntervalMs };
}
