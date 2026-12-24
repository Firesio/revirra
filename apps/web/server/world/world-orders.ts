/** What sponsors and their agents ask of the running world, over RPC. */

import type { DeployRequest, OrderReply } from "@revirra/contract";
import { MAX_SHARED_H3, plannedH3, type AgentUnit } from "@revirra/kernel";
import type { McpReply, NodeBriefing } from "../mcp/types.ts";
import { readStringArray, type JsonRecord } from "../util.ts";
import type { DeployError } from "./chassis.ts";
import { cellsWithin } from "./earth-grid.ts";
import { routeCells } from "./ground-loader.ts";
import { chooseLandingSite, describeLanding } from "./landing-site.ts";
import { readTargetCell } from "./mcp-tool-bridge.ts";
import type { PlaceNames } from "./place-names.ts";
import { sponsorNodeId, type SignalPayload } from "./sponsor-actions.ts";
import type { TerrainTiles } from "./terrain-tiles.ts";
import type { WorldKernel } from "./world-kernel.ts";
import type { ChassisBriefing } from "./world-types.ts";

export interface WorldHost {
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

type Refusal = { ok: false; error: string; status: 400 | 403 | 404 | 409 };
type Landed = Required<Omit<OrderReply, "error">>;

/** What the world did with a deploy, a directive or a ping. */
export type OrderOutcome = (Landed & { ok: true }) | Refusal;
export type DeployOrder = (Landed & { ok: true }) | { ok: false; error: DeployError; status: 400 | 409 };

/** A hardware command as the MCP endpoint hands it over. */
export interface HardwareCommand {
  unitId: string | undefined;
  toolName: string;
  args: JsonRecord;
  diagNote: string | undefined;
}

/** Rings of ground around a landing: the pod may drift, and the crew looks around right away. */
const LANDING_RINGS = 4;

/** Wakes and saves the world after an order, and says where the chassis is. */
async function landed(host: WorldHost, unitId: string, request: DeployRequest | SignalPayload): Promise<Landed & { ok: true }> {
  await host.wake();
  await host.commit();
  const { callsign = "", h3Index = "" } = host.kernel.state.agents[unitId] ?? {};
  const surroundings = describeLanding(host.kernel.state, unitId, "landing" in request ? request : {});
  return { ok: true, unit_id: unitId, callsign, h3_index: h3Index, place: host.kernel.viewer().placeOf(h3Index), surroundings };
}

export async function deployChassis(host: WorldHost, sponsorId: string, request: DeployRequest): Promise<DeployOrder> {
  const { state } = host.kernel;
  const site = await chooseLandingSite({ state, nodeId: sponsorNodeId(sponsorId), names: host.names, tiles: host.tiles, random: Math.random }, request.landing);
  if ("error" in site) return { ok: false, error: site.error, status: 400 };
  await host.cover(cellsWithin(site.h3, LANDING_RINGS));
  const outcome = host.kernel.deploy(sponsorId, request, site.h3, host.nowMs);
  return outcome.ok ? landed(host, outcome.unitId, request) : outcome;
}

export async function signalChassis(host: WorldHost, kind: "directive" | "ping", sponsorId: string, payload: SignalPayload): Promise<OrderOutcome> {
  const outcome = host.kernel.signal(kind, sponsorId, payload, host.nowMs);
  return outcome.ok ? landed(host, outcome.unitId, payload) : outcome;
}

/** Any authenticated MCP request keeps the sponsor's node linked. */
async function linkNode(host: WorldHost, sponsorId: string): Promise<void> {
  await host.wake();
  host.kernel.heartbeat(sponsorNodeId(sponsorId), host.nowMs);
}

function refuseUnit(host: WorldHost, sponsorId: string, requested: string | undefined): McpReply {
  const own = host.kernel.nodeOverview(sponsorNodeId(sponsorId)).units.map((u) => `${u.unit_id} (${u.callsign})`);
  const result = requested && own.length > 0
    ? `[CMD_REJECTED] no chassis ${requested.slice(0, 40)} on your node. Yours: ${own.join(", ")}`
    : "[CMD_REJECTED] no chassis on your node yet: call deploy_chassis first";
  return { ok: false, result, delta: { telemetry: "", rf_messages: [] }, unitId: undefined };
}

/** Places passed on by radio may lie far from any chassis; only charted ground is worth loading for them. */
function sharedCells(kernel: WorldKernel, unit: AgentUnit, args: JsonRecord): string[] {
  return (readStringArray(args, "share_h3") ?? []).map((h) => h.trim().replace(/^h3:/i, "")).filter((h3) => kernel.hasCharted(unit.nodeId, h3)).slice(0, MAX_SHARED_H3);
}

/** Ground a command reaches beyond the surroundings that are always loaded. */
function groundForCommand(kernel: WorldKernel, unit: AgentUnit | undefined, toolName: string, args: JsonRecord): string[] {
  if (unit && toolName === "transmit") return sharedCells(kernel, unit, args);
  const target = toolName === "navigate" || toolName === "lift" ? readTargetCell(args) : null;
  if (!unit || !target) return [];
  return toolName === "lift" ? cellsWithin(target, LANDING_RINGS) : routeCells(plannedH3(unit), target);
}

export async function executeCommand(host: WorldHost, sponsorId: string, command: HardwareCommand): Promise<McpReply> {
  const owned = host.kernel.ownedChassis(sponsorId, command.unitId);
  if (!owned.ok) return refuseUnit(host, sponsorId, command.unitId);
  await linkNode(host, sponsorId);
  await host.cover(groundForCommand(host.kernel, host.kernel.state.agents[owned.unitId], command.toolName, command.args));
  const out = host.kernel.executeTool(owned.unitId, command.toolName, command.args, command.diagNote, host.nowMs);
  await host.commit();
  return { ok: true, result: out.result, delta: out.delta, unitId: owned.unitId };
}

/** Long poll: the request is parked here until a commit brings news for the chassis. */
export async function awaitNews(host: WorldHost, sponsorId: string, requested: string | undefined, maxWaitS: number): Promise<McpReply> {
  const owned = host.kernel.ownedChassis(sponsorId, requested);
  if (!owned.ok) return refuseUnit(host, sponsorId, requested);
  await linkNode(host, sponsorId);
  await host.commit();
  await host.waitForNews(owned.unitId, maxWaitS * 1000);
  const result = host.kernel.hasUnread(owned.unitId) ? "" : host.kernel.quietNote(owned.unitId);
  const delta = host.kernel.readTelemetry(owned.unitId);
  await host.commit();
  return { ok: true, result, delta, unitId: owned.unitId };
}

/** Roster with standing orders, for `list_chassis` and `cold_boot`. */
export async function readRoster(host: WorldHost, sponsorId: string): Promise<NodeBriefing> {
  await linkNode(host, sponsorId);
  await host.commit();
  const overview = host.kernel.nodeOverview(sponsorNodeId(sponsorId));
  const units = overview.units
    .map((u) => host.kernel.briefing(u.unit_id))
    .filter((b): b is ChassisBriefing => b !== null);
  return { node_id: overview.node_id, max_units: overview.max_units, units };
}
