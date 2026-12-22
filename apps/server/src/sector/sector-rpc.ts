/** Internal RPC of `SectorDO` for the sponsor console and the MCP endpoint. */

import type { DoStorageLike, JsonRecord } from "../cf-types.ts";
import { isRecord, jsonResponse, parseJson, readNumber, readString } from "../util.ts";
import type { SectorKernel } from "./kernel-adapter.ts";
import { mergeEffects, noEffects, type ChassisBriefing, type SectorEffects } from "./sector-types.ts";
import { SNAPSHOT_CACHE_CONTROL } from "./snapshots.ts";
import { sponsorNodeId } from "./sponsor-actions.ts";

export interface SectorRpcHost {
  storage: DoStorageLike;
  kernel: SectorKernel;
  nowMs: number;
  /** Leaves `IDLE_SLEEP` and re-arms the sub-tick alarm. */
  wake: () => Promise<void>;
  /** Resolves once the chassis has something its agent has not read, or after `maxWaitMs`. */
  waitForNews: (unitId: string, maxWaitMs: number) => Promise<void>;
  /** Persists the kernel and delivers highlights and the spectator diff. */
  commit: (effects: SectorEffects) => Promise<void>;
  /** Rewrites the public R2 snapshots immediately. */
  publish: () => Promise<void>;
}

export async function readBody(request: Request): Promise<JsonRecord> {
  const parsed = parseJson(await request.text());
  return isRecord(parsed) ? parsed : {};
}

async function handleSponsor(request: Request, host: SectorRpcHost): Promise<Response> {
  const body = await readBody(request);
  const kind = readString(body, "kind");
  const sponsorId = readString(body, "sponsor_id");
  const payload = isRecord(body["payload"]) ? body["payload"] : {};
  if (!sponsorId || (kind !== "deploy" && kind !== "directive" && kind !== "ping")) {
    return jsonResponse({ ok: false, error: "invalid_action" }, 400);
  }
  const outcome = kind === "deploy"
    ? host.kernel.deploy(sponsorId, payload, host.nowMs)
    : host.kernel.signal(kind, sponsorId, payload, host.nowMs);
  if (!outcome.ok) return jsonResponse({ ok: false, error: outcome.error }, outcome.status);
  await host.wake();
  await host.commit(outcome.effects);
  await host.publish();
  const callsign = host.kernel.state.agents[outcome.unitId]?.callsign;
  return jsonResponse({ ok: true, unit_id: outcome.unitId, callsign });
}

/** Any authenticated MCP request keeps the sponsor's node linked. */
async function linkNode(host: SectorRpcHost, sponsorId: string): Promise<SectorEffects> {
  await host.wake();
  return host.kernel.heartbeat(sponsorNodeId(sponsorId), host.nowMs);
}

function refuseUnit(requested: string | undefined): Response {
  const result = requested
    ? "[CMD_REJECTED] unit_id is not a chassis on your node"
    : "[CMD_REJECTED] no chassis on your node yet: call deploy_chassis first";
  return jsonResponse({ ok: false, result });
}

async function handleMcpCall(request: Request, host: SectorRpcHost): Promise<Response> {
  const body = await readBody(request);
  const sponsorId = readString(body, "sponsor_id") ?? "";
  const requested = readString(body, "unit_id");
  const owned = host.kernel.ownedChassis(sponsorId, requested);
  if (!owned.ok) return refuseUnit(requested);
  const linked = await linkNode(host, sponsorId);
  const args = isRecord(body["args"]) ? body["args"] : {};
  const out = host.kernel.executeTool(owned.unitId, readString(body, "tool_name") ?? "", args, readString(body, "diag_note"), host.nowMs);
  await host.commit(mergeEffects(linked, out.effects));
  return jsonResponse({ ok: true, result: out.result, delta: out.delta, unit_id: owned.unitId });
}

/** Long poll: the request is parked here until a commit brings news for the chassis. */
async function handleMcpAwait(request: Request, host: SectorRpcHost): Promise<Response> {
  const body = await readBody(request);
  const sponsorId = readString(body, "sponsor_id") ?? "";
  const requested = readString(body, "unit_id");
  const owned = host.kernel.ownedChassis(sponsorId, requested);
  if (!owned.ok) return refuseUnit(requested);
  await host.commit(await linkNode(host, sponsorId));
  await host.waitForNews(owned.unitId, (readNumber(body, "max_wait_s") ?? 1) * 1000);
  const delta = host.kernel.readTelemetry(owned.unitId);
  await host.commit(noEffects());
  return jsonResponse({ ok: true, delta, unit_id: owned.unitId });
}

/** Roster with standing orders, for `list_chassis` and `cold_boot`. */
async function handleMcpNode(request: Request, host: SectorRpcHost): Promise<Response> {
  const sponsorId = readString(await readBody(request), "sponsor_id") ?? "";
  await host.commit(await linkNode(host, sponsorId));
  const overview = host.kernel.nodeOverview(sponsorNodeId(sponsorId));
  const units = overview.units
    .map((u) => host.kernel.briefing(u.unit_id))
    .filter((b): b is ChassisBriefing => b !== null);
  return jsonResponse({ ...overview, units });
}

async function handleNode(request: Request, host: SectorRpcHost): Promise<Response> {
  const sponsorId = readString(await readBody(request), "sponsor_id") ?? "";
  return jsonResponse(host.kernel.nodeOverview(sponsorNodeId(sponsorId)));
}

const POST_ROUTES: Readonly<Record<string, (request: Request, host: SectorRpcHost) => Promise<Response>>> = {
  "/rpc/sponsor": handleSponsor,
  "/rpc/node": handleNode,
  "/rpc/mcp-node": handleMcpNode,
  "/rpc/mcp-call": handleMcpCall,
  "/rpc/mcp-await": handleMcpAwait,
};

export async function routeSectorRpc(request: Request, url: URL, host: SectorRpcHost): Promise<Response | null> {
  if (request.method === "GET" && url.pathname === "/rpc/planet") {
    return jsonResponse(host.kernel.buildPlanetSnapshot(), 200, { "cache-control": SNAPSHOT_CACHE_CONTROL });
  }
  const handler = request.method === "POST" ? POST_ROUTES[url.pathname] : undefined;
  return handler ? handler(request, host) : null;
}
