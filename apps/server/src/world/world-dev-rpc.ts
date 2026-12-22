/** Localhost world controls (time, weather, pacing). The gateway never forwards them in production. */

import { jsonResponse, readNumber, readString } from "../util.ts";
import { SUBTICK_INTERVAL_MS, armNextAlarm } from "./alarm-mux.ts";
import { parseDevPacingMode } from "./dev-pacing.ts";
import { readBody, type WorldRpcHost } from "./world-rpc.ts";

async function handleAdvance(request: Request, host: WorldRpcHost): Promise<Response> {
  const count = readNumber(await readBody(request), "count") ?? 1;
  await host.wake();
  for (let i = 0; i < Math.max(1, Math.min(200, Math.floor(count))); i += 1) {
    await host.cover([]);
    host.kernel.stepSubtick(host.nowMs + i * SUBTICK_INTERVAL_MS);
  }
  await host.commit();
  await host.publish();
  return jsonResponse({ ok: true, subtick: host.kernel.state.clock.subtickCount, epoch_iso: host.kernel.epochIso });
}

async function handleWorldEvent(request: Request, host: WorldRpcHost): Promise<Response> {
  const body = await readBody(request);
  await host.wake();
  if (!host.kernel.triggerWorldEvent(body, host.nowMs)) return jsonResponse({ ok: false, error: "invalid_event" }, 400);
  await host.commit();
  await host.publish();
  return jsonResponse({ ok: true, subtick: host.kernel.state.clock.subtickCount });
}

async function handlePacing(request: Request, host: WorldRpcHost): Promise<Response> {
  const mode = parseDevPacingMode(readString(await readBody(request), "mode"));
  if (!mode) return jsonResponse({ ok: false, error: "invalid_pacing_mode" }, 400);
  host.kernel.setDevPacing(mode);
  await host.wake();
  await host.commit();
  const alarmIntervalMs = host.kernel.getAlarmIntervalMs();
  await armNextAlarm(host.storage, "ACTIVE_PACING", host.nowMs, alarmIntervalMs);
  return jsonResponse({ ok: true, pacing: mode, alarm_interval_ms: alarmIntervalMs });
}

export async function routeWorldDevRpc(request: Request, url: URL, host: WorldRpcHost): Promise<Response | null> {
  if (request.method === "POST" && url.pathname === "/rpc/dev-advance") return handleAdvance(request, host);
  if (request.method === "POST" && url.pathname === "/rpc/dev-event") return handleWorldEvent(request, host);
  if (request.method === "POST" && url.pathname === "/rpc/dev-pacing") return handlePacing(request, host);
  if (request.method === "GET" && url.pathname === "/rpc/dev-inspect") {
    return jsonResponse({ ...host.kernel.observerSnapshot(), devPacing: host.kernel.getDevPacing(), alarmIntervalMs: host.kernel.getAlarmIntervalMs() });
  }
  return null;
}
