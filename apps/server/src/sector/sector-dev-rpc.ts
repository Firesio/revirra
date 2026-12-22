/** Localhost world controls (time, weather, pacing). The gateway never forwards them in production. */

import { jsonResponse, readNumber, readString } from "../util.ts";
import { armNextAlarm } from "./alarm-mux.ts";
import { parseDevPacingMode } from "./dev-pacing.ts";
import { readBody, type SectorRpcHost } from "./sector-rpc.ts";
import { noEffects } from "./sector-types.ts";

async function handleAdvance(request: Request, host: SectorRpcHost): Promise<Response> {
  const count = readNumber(await readBody(request), "count") ?? 1;
  await host.wake();
  await host.commit(host.kernel.advanceSubticks(count, host.nowMs));
  await host.publish();
  return jsonResponse({ ok: true, subtick: host.kernel.state.clock.subtickCount, epoch_iso: host.kernel.epochIso });
}

async function handleWorldEvent(request: Request, host: SectorRpcHost): Promise<Response> {
  const body = await readBody(request);
  await host.wake();
  const effects = host.kernel.triggerWorldEvent(body, host.nowMs);
  if (!effects) return jsonResponse({ ok: false, error: "unknown_event_kind" }, 400);
  await host.commit(effects);
  await host.publish();
  return jsonResponse({ ok: true, subtick: host.kernel.state.clock.subtickCount });
}

async function handlePacing(request: Request, host: SectorRpcHost): Promise<Response> {
  const mode = parseDevPacingMode(readString(await readBody(request), "mode"));
  if (!mode) return jsonResponse({ ok: false, error: "invalid_pacing_mode" }, 400);
  host.kernel.setDevPacing(mode);
  await host.wake();
  await host.commit(noEffects());
  const alarmIntervalMs = host.kernel.getAlarmIntervalMs();
  await armNextAlarm(host.storage, "ACTIVE_PACING", host.nowMs, alarmIntervalMs);
  return jsonResponse({ ok: true, pacing: mode, alarm_interval_ms: alarmIntervalMs });
}

export async function routeSectorDevRpc(request: Request, url: URL, host: SectorRpcHost): Promise<Response | null> {
  if (request.method === "POST" && url.pathname === "/rpc/dev-advance") return handleAdvance(request, host);
  if (request.method === "POST" && url.pathname === "/rpc/dev-event") return handleWorldEvent(request, host);
  if (request.method === "POST" && url.pathname === "/rpc/dev-pacing") return handlePacing(request, host);
  if (request.method === "GET" && url.pathname === "/rpc/dev-inspect") {
    return jsonResponse({ ...host.kernel.observerSnapshot(), devPacing: host.kernel.getDevPacing(), alarmIntervalMs: host.kernel.getAlarmIntervalMs() });
  }
  return null;
}
