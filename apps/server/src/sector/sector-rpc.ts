/**
 * Internal RPC handlers for MCP tool execution, telemetry reads, cold-boot context,
 * and localhost dev lifecycle hooks on `SectorDO`.
 */

import type { DoStorageLike, Env, JsonRecord } from "../cf-types.ts";
import { isRecord, jsonResponse, parseJson, readNumber, readString } from "../util.ts";
import { armNextAlarm } from "./alarm-mux.ts";
import { runBeliefLlmJudge } from "./belief-monitor.ts";
import { buildSandboxResetAdapter } from "./dev-sandbox.ts";
import { buildAdapterFromDevInit } from "./dev-init.ts";
import { parseDevPacingMode } from "./dev-pacing.ts";
import { saveKernelSnapshot } from "./kernel-snapshot.ts";
import type { SectorKernelPort, SectorStepOutput, SectorUnitRecord, SectorWorldSnapshot } from "./kernel-port.ts";
import { RealSectorKernelAdapter } from "./real-kernel-adapter.ts";
import { publishBootstrapSnapshot, publishHighlightsSnapshot, publishWebSnapshots } from "./snapshots.ts";
import { flushDirtyWorld } from "./storage.ts";

export interface SectorRpcHost {
  storage: DoStorageLike;
  env: Env;
  world: SectorWorldSnapshot;
  kernel: SectorKernelPort;
  nowMs: number;
  setKernel: (next: SectorKernelPort) => void;
  emptyStep: (dirtyUnits: string[]) => SectorStepOutput;
  broadcastDiff?: (diff: JsonRecord, subtick: number) => void;
}

function resetSqliteEntities(storage: DoStorageLike): void {
  storage.transactionSync(() => {
    storage.sql.exec("DELETE FROM units");
    storage.sql.exec("DELETE FROM cells");
    storage.sql.exec("DELETE FROM structures");
    storage.sql.exec("DELETE FROM timers");
  });
}

async function applyFreshAdapter(host: SectorRpcHost, sectorId: string, adapter: RealSectorKernelAdapter): Promise<SectorUnitRecord[]> {
  host.setKernel(adapter);
  resetSqliteEntities(host.storage);
  host.world.sector_id = sectorId;
  host.world.mode = "ACTIVE_PACING";
  host.world.subtick = 0;
  host.world.epoch_iso = "2427-04-12T08:00:00.000Z";
  host.world.cells.clear();
  host.world.units.clear();
  host.world.structures.clear();
  host.world.timers.clear();
  const cells = adapter.initialSectorCells();
  for (const c of cells) host.world.cells.set(c.h3_index, c);
  const units = adapter.initialSectorUnits();
  for (const u of units) host.world.units.set(u.unit_id, u);
  const step = host.emptyStep(units.map((u) => u.unit_id));
  step.dirty_cells = cells.map((c) => c.h3_index);
  flushDirtyWorld(host.storage, host.world, step);
  saveKernelSnapshot(host.storage, adapter);
  await armNextAlarm(host.storage, host.world.mode, host.nowMs, host.world.timers.values(), adapter.getAlarmIntervalMs());
  const snaps = adapter.buildWebSnapshots();
  await publishWebSnapshots(host.env.WORLD_BUCKET, host.world.sector_id, snaps);
  host.broadcastDiff?.(snaps.bootstrap, 0);
  return units;
}

async function handleRpcDevInit(request: Request, host: SectorRpcHost): Promise<Response> {
  const parsed = parseJson(await request.text());
  if (!isRecord(parsed)) return jsonResponse({ error: "invalid_json" }, 400);
  const built = buildAdapterFromDevInit(parsed);
  if (!built) return jsonResponse({ error: "invalid_dev_init_payload" }, 400);
  const units = await applyFreshAdapter(host, built.sectorId, built.adapter);
  const meta = Object.values(built.adapter.state.agents).map((a) => ({
    unit_id: a.agentId,
    callsign: a.callsign,
    loadout: a.loadout,
    node_id: a.nodeId,
    sponsor_tag: a.sponsorOperatorTag,
    hosting_mode: a.controlMode === "link_cli" ? "link" : a.controlMode,
    h3_index: a.h3Index,
  }));
  return jsonResponse({ ok: true, sector_id: built.sectorId, pacing: built.adapter.getDevPacing(), units: meta.length > 0 ? meta : units.map((u) => ({ unit_id: u.unit_id, callsign: u.callsign })) });
}

async function handleRpcDevSandbox(request: Request, host: SectorRpcHost): Promise<Response> {
  const parsed = parseJson(await request.text());
  const body = isRecord(parsed) ? parsed : {};
  if (!(host.kernel instanceof RealSectorKernelAdapter)) {
    return jsonResponse({ error: "sector_not_initialized" }, 400);
  }
  const rawMode = readString(body, "hosting_mode");
  const hostingMode = rawMode === "mcp" || rawMode === "link" ? rawMode : "house";
  const built = buildSandboxResetAdapter(
    Object.values(host.kernel.state.cells),
    host.kernel.state.landingCorridorH3,
    {
      sectorId: host.world.sector_id,
      players: readNumber(body, "players") ?? 3,
      agentsPerPlayer: readNumber(body, "agents_per_player") ?? 2,
      hostingMode,
      seed: readNumber(body, "seed"),
      pacing: parseDevPacingMode(readString(body, "pacing")),
    },
  );
  await applyFreshAdapter(host, host.world.sector_id, built.adapter);
  return jsonResponse({
    ok: true,
    sector_id: host.world.sector_id,
    players: built.players,
    agents_per_player: built.agentsPerPlayer,
    pacing: built.adapter.getDevPacing(),
    units: built.unitsMeta,
  });
}

async function syncSnapshots(host: SectorRpcHost, highlights: readonly unknown[]): Promise<void> {
  if (host.kernel.buildWebSnapshots) {
    await publishWebSnapshots(host.env.WORLD_BUCKET, host.world.sector_id, host.kernel.buildWebSnapshots());
    return;
  }
  await publishBootstrapSnapshot(host.env.WORLD_BUCKET, host.world);
  if (highlights.length > 0) {
    await publishHighlightsSnapshot(host.env.WORLD_BUCKET, host.world.sector_id, highlights);
  }
}

async function wakeIfSleeping(host: SectorRpcHost): Promise<void> {
  if (host.world.mode === "IDLE_SLEEP") {
    host.world.mode = "ACTIVE_PACING";
    await armNextAlarm(host.storage, host.world.mode, host.nowMs, host.world.timers.values(), host.kernel.getAlarmIntervalMs?.());
  }
}

export async function runPendingBeliefJudge(host: { env: Env; kernel: SectorKernelPort }, unitId: string): Promise<void> {
  const judgeJob = host.kernel.consumePendingBeliefJudge?.(unitId) ?? null;
  if (judgeJob && host.kernel.applyBeliefJudgeResult) {
    const verdict = await runBeliefLlmJudge(host.env.AI, judgeJob.callsign, judgeJob.recentSamples, judgeJob.triggerReason);
    if (verdict) host.kernel.applyBeliefJudgeResult(unitId, verdict);
  }
}

async function handleRpcMcpCall(request: Request, host: SectorRpcHost): Promise<Response> {
  const parsed = parseJson(await request.text());
  if (!isRecord(parsed)) {
    return jsonResponse({ error: "invalid_json" }, 400);
  }
  const unitId = readString(parsed, "unit_id") ?? "";
  const expectedNodeId = readString(parsed, "expected_node_id");
  const toolName = readString(parsed, "tool_name") ?? "";
  const args = isRecord(parsed["args"]) ? parsed["args"] : {};
  const diagNote = readString(parsed, "diag_note");
  if (expectedNodeId && host.kernel.getNodeUnits) {
    const allowed = host.kernel.getNodeUnits(expectedNodeId).some((u) => u.unit_id === unitId);
    if (!allowed) {
      return jsonResponse({ result: "[CMD_REJECTED] unauthorized unit outside node", delta: { telemetry: "", rf_messages: [], pending_count: 0 } }, 403);
    }
  }
  if (!host.kernel.executeMcpTool) {
    return jsonResponse({ result: `[CMD_ACCEPTED] ${toolName}`, delta: { telemetry: "", rf_messages: [], pending_count: 0 } });
  }
  await wakeIfSleeping(host);
  const out = host.kernel.executeMcpTool(host.world, unitId, toolName, args, diagNote, host.nowMs);
  await runPendingBeliefJudge(host, unitId);
  flushDirtyWorld(host.storage, host.world, out.step);
  saveKernelSnapshot(host.storage, host.kernel);
  if (out.step.spectator_diff) host.broadcastDiff?.(out.step.spectator_diff, host.world.subtick);
  await syncSnapshots(host, out.step.highlights);
  return jsonResponse({ result: out.result, delta: out.delta });
}

async function handleRpcDevAdvance(request: Request, host: SectorRpcHost): Promise<Response> {
  const parsed = parseJson(await request.text());
  const count = isRecord(parsed) ? (readNumber(parsed, "count") ?? 1) : 1;
  await wakeIfSleeping(host);
  const step = host.kernel.advanceSubticks
    ? host.kernel.advanceSubticks(host.world, count, host.nowMs)
    : host.kernel.stepSubtick(host.world, host.nowMs);
  flushDirtyWorld(host.storage, host.world, step);
  saveKernelSnapshot(host.storage, host.kernel);
  if (step.spectator_diff) host.broadcastDiff?.(step.spectator_diff, host.world.subtick);
  await syncSnapshots(host, step.highlights);
  return jsonResponse({ ok: true, subtick: host.world.subtick, epoch_iso: host.world.epoch_iso });
}

async function handleRpcDevEvent(request: Request, host: SectorRpcHost): Promise<Response> {
  const parsed = parseJson(await request.text());
  if (!isRecord(parsed)) return jsonResponse({ error: "invalid_json" }, 400);
  await wakeIfSleeping(host);
  const step = host.kernel.triggerDevEvent ? host.kernel.triggerDevEvent(host.world, parsed, host.nowMs) : host.emptyStep([]);
  if (step.error) return jsonResponse({ ok: false, error: step.error }, step.status ?? 409);
  flushDirtyWorld(host.storage, host.world, step);
  saveKernelSnapshot(host.storage, host.kernel);
  if (step.spectator_diff) host.broadcastDiff?.(step.spectator_diff, host.world.subtick);
  await syncSnapshots(host, step.highlights);
  const eventKind = readString(parsed, "kind");
  if (eventKind === "set_pacing") {
    const alarmIntervalMs = host.kernel.getAlarmIntervalMs?.() ?? null;
    await armNextAlarm(host.storage, host.world.mode, host.nowMs, host.world.timers.values(), alarmIntervalMs ?? undefined);
    return jsonResponse({ ok: true, subtick: host.world.subtick, pacing: host.kernel.getDevPacing?.() ?? null, alarm_interval_ms: alarmIntervalMs });
  }
  if (eventKind === "deploy" && step.dirty_units[0]) {
    const unitId = step.dirty_units[0];
    const agent = host.kernel instanceof RealSectorKernelAdapter ? host.kernel.state.agents[unitId] : undefined;
    return jsonResponse({ ok: true, subtick: host.world.subtick, unit_id: unitId, callsign: agent?.callsign ?? unitId, node_id: agent?.nodeId ?? "" });
  }
  return jsonResponse({ ok: true, subtick: host.world.subtick });
}

async function handleMcpAuxRpc(request: Request, url: URL, host: SectorRpcHost): Promise<Response | null> {
  if (request.method === "POST" && url.pathname === "/rpc/mcp-await") {
    const parsed = parseJson(await request.text());
    const unitId = isRecord(parsed) ? (readString(parsed, "unit_id") ?? "") : "";
    const delta = host.kernel.readMcpTelemetry ? host.kernel.readMcpTelemetry(unitId, true) : { telemetry: "[CARRIER: NOMINAL]", rf_messages: [], pending_count: 0 };
    saveKernelSnapshot(host.storage, host.kernel);
    return jsonResponse({ delta });
  }
  if (request.method === "GET" && url.pathname === "/rpc/mcp-boot") {
    const ctx = host.kernel.getColdBootContext?.(url.searchParams.get("unit") ?? "") ?? null;
    return ctx ? jsonResponse(ctx) : jsonResponse({ error: "unit_not_found" }, 404);
  }
  if (request.method === "GET" && url.pathname === "/rpc/mcp-node-units") {
    const nodeId = url.searchParams.get("node") ?? "";
    return jsonResponse({ node_id: nodeId, units: host.kernel.getNodeUnits?.(nodeId) ?? [] });
  }
  return null;
}

export async function routeSectorExtendedRpc(request: Request, url: URL, host: SectorRpcHost): Promise<Response | null> {
  if (request.method === "POST" && url.pathname === "/rpc/mcp-call") return handleRpcMcpCall(request, host);
  const aux = await handleMcpAuxRpc(request, url, host);
  if (aux) return aux;
  if (request.method === "POST" && url.pathname === "/rpc/dev-init") return handleRpcDevInit(request, host);
  if (request.method === "POST" && url.pathname === "/rpc/dev-sandbox") return handleRpcDevSandbox(request, host);
  if (request.method === "POST" && url.pathname === "/rpc/dev-advance") return handleRpcDevAdvance(request, host);
  if (request.method === "POST" && url.pathname === "/rpc/dev-event") return handleRpcDevEvent(request, host);
  if (request.method === "GET" && url.pathname === "/rpc/dev-inspect") {
    const snap = host.kernel.getObserverSnapshot?.() ?? { sector_id: host.world.sector_id, subtick: host.world.subtick };
    return jsonResponse({ ...snap, devPacing: host.kernel.getDevPacing?.() ?? null, alarmIntervalMs: host.kernel.getAlarmIntervalMs?.() ?? null });
  }
  if (request.method === "GET" && url.pathname === "/rpc/planet") {
    return jsonResponse(host.kernel.buildPlanetSnapshot?.() ?? { epochIso: host.world.epoch_iso, dayNumber: 1, biospherePct: 0, globalAvgPh: 3.3, globalAvgAirPurity: 0.44, totalLiveUnits: host.world.units.size, totalStructuresOnline: host.world.structures.size, seedheads: [] });
  }
  return null;
}
