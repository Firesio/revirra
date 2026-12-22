/** Internal RPC of `WorldDO` for the sponsor console and the MCP endpoint. */

import { plannedH3, type AgentUnit } from "@revirra/kernel";
import type { DoStorageLike, JsonRecord } from "../cf-types.ts";
import { isRecord, jsonResponse, parseJson, readNumber, readString } from "../util.ts";
import { routeCells } from "./ground-loader.ts";
import { chooseLandingSite, describeLanding } from "./landing-site.ts";
import { readTargetCell } from "./mcp-tool-bridge.ts";
import type { PlaceNames } from "./place-names.ts";
import type { TerrainTiles } from "./terrain-tiles.ts";
import { cellsWithin } from "./earth-grid.ts";
import type { DeployOutcome, WorldKernel } from "./world-kernel.ts";
import type { ChassisBriefing } from "./world-types.ts";
import { sponsorNodeId } from "./sponsor-actions.ts";

export interface WorldRpcHost {
  storage: DoStorageLike;
  kernel: WorldKernel;
  nowMs: number;
  names: PlaceNames;
  tiles: TerrainTiles;
  /** Brings this ground into the simulation, next to what every chassis already needs. */
  cover: (cells: readonly string[]) => Promise<void>;
  /** Leaves `IDLE_SLEEP` and re-arms the sub-tick alarm. */
  wake: () => Promise<void>;
  /** Resolves once the chassis has something its agent has not read, or after `maxWaitMs`. */
  waitForNews: (unitId: string, maxWaitMs: number) => Promise<void>;
  /** Persists the world, wakes parked requests and updates live viewers. */
  commit: () => Promise<void>;
  /** Rewrites the public R2 snapshot immediately. */
  publish: () => Promise<void>;
}

export async function readBody(request: Request): Promise<JsonRecord> {
  const parsed = parseJson(await request.text());
  return isRecord(parsed) ? parsed : {};
}

/** Rings of ground around a landing: the pod may drift, and the crew looks around right away. */
const LANDING_RINGS = 4;

async function deploy(host: WorldRpcHost, sponsorId: string, payload: JsonRecord): Promise<DeployOutcome> {
  const { state } = host.kernel;
  const site = await chooseLandingSite({ state, nodeId: sponsorNodeId(sponsorId), names: host.names, tiles: host.tiles, random: Math.random }, payload);
  if ("error" in site) return { ok: false, error: site.error, status: 400 };
  await host.cover(cellsWithin(site.h3, LANDING_RINGS));
  return host.kernel.deploy(sponsorId, payload, site.h3, host.nowMs);
}

async function handleSponsor(request: Request, host: WorldRpcHost): Promise<Response> {
  const body = await readBody(request);
  const kind = readString(body, "kind");
  const sponsorId = readString(body, "sponsor_id");
  const payload = isRecord(body["payload"]) ? body["payload"] : {};
  if (!sponsorId || (kind !== "deploy" && kind !== "directive" && kind !== "ping")) {
    return jsonResponse({ ok: false, error: "invalid_action" }, 400);
  }
  const outcome = kind === "deploy" ? await deploy(host, sponsorId, payload) : host.kernel.signal(kind, sponsorId, payload, host.nowMs);
  if (!outcome.ok) return jsonResponse({ ok: false, error: outcome.error }, outcome.status);
  await host.wake();
  await host.commit();
  const { callsign, h3Index = "" } = host.kernel.state.agents[outcome.unitId] ?? {};
  return jsonResponse({ ok: true, unit_id: outcome.unitId, callsign, h3_index: h3Index, place: host.kernel.viewer().placeOf(h3Index), surroundings: describeLanding(host.kernel.state, outcome.unitId, payload) });
}

/** Any authenticated MCP request keeps the sponsor's node linked. */
async function linkNode(host: WorldRpcHost, sponsorId: string): Promise<void> {
  await host.wake();
  host.kernel.heartbeat(sponsorNodeId(sponsorId), host.nowMs);
}

function refuseUnit(host: WorldRpcHost, sponsorId: string, requested: string | undefined): Response {
  const own = host.kernel.nodeOverview(sponsorNodeId(sponsorId)).units.map((u) => `${u.unit_id} (${u.callsign})`);
  const result = requested && own.length > 0
    ? `[CMD_REJECTED] no chassis ${requested.slice(0, 40)} on your node. Yours: ${own.join(", ")}`
    : "[CMD_REJECTED] no chassis on your node yet: call deploy_chassis first";
  return jsonResponse({ ok: false, result });
}

/** Ground a command reaches beyond the surroundings that are always loaded. */
function groundForCommand(unit: AgentUnit | undefined, toolName: string, args: JsonRecord): string[] {
  const target = toolName === "navigate" || toolName === "lift" ? readTargetCell(args) : null;
  if (!unit || !target) return [];
  return toolName === "lift" ? cellsWithin(target, LANDING_RINGS) : routeCells(plannedH3(unit), target);
}

async function handleMcpCall(request: Request, host: WorldRpcHost): Promise<Response> {
  const body = await readBody(request);
  const sponsorId = readString(body, "sponsor_id") ?? "";
  const requested = readString(body, "unit_id");
  const owned = host.kernel.ownedChassis(sponsorId, requested);
  if (!owned.ok) return refuseUnit(host, sponsorId, requested);
  await linkNode(host, sponsorId);
  const args = isRecord(body["args"]) ? body["args"] : {};
  const toolName = readString(body, "tool_name") ?? "";
  await host.cover(groundForCommand(host.kernel.state.agents[owned.unitId], toolName, args));
  const out = host.kernel.executeTool(owned.unitId, toolName, args, readString(body, "diag_note"), host.nowMs);
  await host.commit();
  return jsonResponse({ ok: true, result: out.result, delta: out.delta, unit_id: owned.unitId });
}

/** Long poll: the request is parked here until a commit brings news for the chassis. */
async function handleMcpAwait(request: Request, host: WorldRpcHost): Promise<Response> {
  const body = await readBody(request);
  const sponsorId = readString(body, "sponsor_id") ?? "";
  const requested = readString(body, "unit_id");
  const owned = host.kernel.ownedChassis(sponsorId, requested);
  if (!owned.ok) return refuseUnit(host, sponsorId, requested);
  await linkNode(host, sponsorId);
  await host.commit();
  await host.waitForNews(owned.unitId, (readNumber(body, "max_wait_s") ?? 1) * 1000);
  const result = host.kernel.hasUnread(owned.unitId) ? "" : host.kernel.quietNote(owned.unitId);
  const delta = host.kernel.readTelemetry(owned.unitId);
  await host.commit();
  return jsonResponse({ ok: true, result, delta, unit_id: owned.unitId });
}

/** Roster with standing orders, for `list_chassis` and `cold_boot`. */
async function handleMcpNode(request: Request, host: WorldRpcHost): Promise<Response> {
  const sponsorId = readString(await readBody(request), "sponsor_id") ?? "";
  await linkNode(host, sponsorId);
  await host.commit();
  const overview = host.kernel.nodeOverview(sponsorNodeId(sponsorId));
  const units = overview.units
    .map((u) => host.kernel.briefing(u.unit_id))
    .filter((b): b is ChassisBriefing => b !== null);
  return jsonResponse({ ...overview, units });
}

async function handleNode(request: Request, host: WorldRpcHost): Promise<Response> {
  const sponsorId = readString(await readBody(request), "sponsor_id") ?? "";
  return jsonResponse(host.kernel.nodeOverview(sponsorNodeId(sponsorId)));
}

const POST_ROUTES: Readonly<Record<string, (request: Request, host: WorldRpcHost) => Promise<Response>>> = {
  "/rpc/sponsor": handleSponsor,
  "/rpc/node": handleNode,
  "/rpc/mcp-node": handleMcpNode,
  "/rpc/mcp-call": handleMcpCall,
  "/rpc/mcp-await": handleMcpAwait,
};

export async function routeWorldRpc(request: Request, url: URL, host: WorldRpcHost): Promise<Response | null> {
  const handler = request.method === "POST" ? POST_ROUTES[url.pathname] : undefined;
  return handler ? handler(request, host) : null;
}
