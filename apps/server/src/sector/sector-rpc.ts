/**
 * Internal RPC handlers for MCP tool execution, telemetry reads, cold-boot context,
 * and localhost dev lifecycle hooks on `SectorDO`.
 */

import type { DoStorageLike, Env, JsonRecord } from "../cf-types.ts";
import { isRecord, jsonResponse, parseJson, readNumber, readString } from "../util.ts";
import { armNextAlarm } from "./alarm-mux.ts";
import { runBeliefLlmJudge } from "./belief-monitor.ts";
import { buildAdapterFromDevInit } from "./dev-init.ts";
import { saveKernelSnapshot } from "./kernel-snapshot.ts";
import type { SectorKernelPort, SectorStepOutput, SectorUnitRecord, SectorWorldSnapshot } from "./kernel-port.ts";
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

async function handleRpcDevInit(request: Request, host: SectorRpcHost): Promise<Response> {
  const parsed = parseJson(await request.text());
  if (!isRecord(parsed)) {
    return jsonResponse({ error: "invalid_json" }, 400);
  }
  const built = buildAdapterFromDevInit(parsed);
  if (!built) {
    return jsonResponse({ error: "invalid_dev_init_payload" }, 400);
  }
  host.setKernel(built.adapter);
  resetSqliteEntities(host.storage);
  host.world.sector_id = built.sectorId;
  host.world.mode = "ACTIVE_PACING";
  host.world.subtick = 0;
  host.world.epoch_iso = "2427-04-12T08:00:00.000Z";
  host.world.cells.clear();
  host.world.units.clear();
  host.world.structures.clear();
  host.world.timers.clear();
  const cells = built.adapter.initialSectorCells();
  for (const c of cells) {
    host.world.cells.set(c.h3_index, c);
  }
  const units: SectorUnitRecord[] = built.adapter.initialSectorUnits();
  for (const u of units) {
    host.world.units.set(u.unit_id, u);
  }
  const step = host.emptyStep(units.map((u) => u.unit_id));
  step.dirty_cells = cells.map((c) => c.h3_index);
  flushDirtyWorld(host.storage, host.world, step);
  saveKernelSnapshot(host.storage, built.adapter);
  await armNextAlarm(host.storage, host.world.mode, host.nowMs, host.world.timers.values());
  await publishWebSnapshots(host.env.WORLD_BUCKET, host.world.sector_id, built.adapter.buildWebSnapshots());
  return jsonResponse({ ok: true, sector_id: built.sectorId, units: units.map((u) => ({ unit_id: u.unit_id, callsign: u.callsign })) });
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
    await armNextAlarm(host.storage, host.world.mode, host.nowMs, host.world.timers.values());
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
  if (!isRecord(parsed)) {
    return jsonResponse({ error: "invalid_json" }, 400);
  }
  await wakeIfSleeping(host);
  const step = host.kernel.triggerDevEvent
    ? host.kernel.triggerDevEvent(host.world, parsed, host.nowMs)
    : host.emptyStep([]);
  flushDirtyWorld(host.storage, host.world, step);
  saveKernelSnapshot(host.storage, host.kernel);
  if (step.spectator_diff) host.broadcastDiff?.(step.spectator_diff, host.world.subtick);
  await syncSnapshots(host, step.highlights);
  return jsonResponse({ ok: true, subtick: host.world.subtick });
}

export async function routeSectorExtendedRpc(request: Request, url: URL, host: SectorRpcHost): Promise<Response | null> {
  if (request.method === "POST" && url.pathname === "/rpc/mcp-call") {
    return handleRpcMcpCall(request, host);
  }
  if (request.method === "POST" && url.pathname === "/rpc/mcp-await") {
    const parsed = parseJson(await request.text());
    const unitId = isRecord(parsed) ? (readString(parsed, "unit_id") ?? "") : "";
    const delta = host.kernel.readMcpTelemetry
      ? host.kernel.readMcpTelemetry(unitId, true)
      : { telemetry: "[CARRIER: NOMINAL]", rf_messages: [], pending_count: 0 };
    saveKernelSnapshot(host.storage, host.kernel);
    return jsonResponse({ delta });
  }
  if (request.method === "GET" && url.pathname === "/rpc/mcp-boot") {
    const unitId = url.searchParams.get("unit") ?? "";
    const ctx = host.kernel.getColdBootContext?.(unitId) ?? null;
    return ctx ? jsonResponse(ctx) : jsonResponse({ error: "unit_not_found" }, 404);
  }
  if (request.method === "GET" && url.pathname === "/rpc/mcp-node-units") {
    const nodeId = url.searchParams.get("node") ?? "";
    const units = host.kernel.getNodeUnits?.(nodeId) ?? [];
    return jsonResponse({ node_id: nodeId, units });
  }
  if (request.method === "POST" && url.pathname === "/rpc/dev-init") {
    return handleRpcDevInit(request, host);
  }
  if (request.method === "POST" && url.pathname === "/rpc/dev-advance") {
    return handleRpcDevAdvance(request, host);
  }
  if (request.method === "POST" && url.pathname === "/rpc/dev-event") {
    return handleRpcDevEvent(request, host);
  }
  if (request.method === "GET" && url.pathname === "/rpc/dev-inspect") {
    return jsonResponse(host.kernel.getObserverSnapshot?.() ?? { sector_id: host.world.sector_id, subtick: host.world.subtick });
  }
  if (request.method === "GET" && url.pathname === "/rpc/planet") {
    return jsonResponse(host.kernel.buildPlanetSnapshot?.() ?? { epochIso: host.world.epoch_iso, dayNumber: 1, biospherePct: 0, globalAvgPh: 3.3, globalAvgAirPurity: 0.44, totalLiveUnits: host.world.units.size, totalStructuresOnline: host.world.structures.size, seedheads: [] });
  }
  return null;
}
