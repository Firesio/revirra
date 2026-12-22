/** Chassis deployment and per-node roster: the one path for web and MCP deploys. */

import {
  createAgentUnit,
  findNodeBestShelterTier,
  maskSponsorOperatorTag,
  type AgentUnit,
  type CatalogueData,
  type LoadoutId,
  type WorldState,
} from "@revirra/kernel";
import type { JsonRecord } from "../cf-types.ts";
import { readString } from "../util.ts";
import { hasAbuse } from "./public-text.ts";
import type { ChassisSummary, NodeOverview } from "./sector-types.ts";
import { sponsorNodeId } from "./sponsor-actions.ts";

export const MAX_UNITS_PER_NODE = 4;
export const LOADOUTS = ["SURVEYOR", "EXTRACTOR", "HAULER", "BUILDER"] as const;

const CALLSIGN_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 _-]{0,23}$/;
const MAX_ORDER_CHARS = 200;
const DEFAULT_SAFETY_RULE = "Preserve chassis integrity; halt exposed ops below 15% battery.";
const DEFAULT_MISSION = "Recover clean power parts and revive soil ecosystems.";

export type DeployError = "unit_limit_reached" | "invalid_loadout" | "invalid_callsign" | "callsign_taken" | "invalid_orders";

export type DeployResult = { ok: true; agent: AgentUnit } | { ok: false; error: DeployError; status: 400 | 409 };

interface DeployRequest {
  loadout: LoadoutId;
  callsign: string | undefined;
  safetyRule: string;
  mission: string;
}

/** A destroyed chassis keeps its slot while the Orbital Foundry still owes a rebuild. */
function holdsSlot(state: WorldState, agent: AgentUnit): boolean {
  return agent.lifecycleState !== "DESTROYED" || state.timers.some((t) => t.kind === "FOUNDRY_REBUILD" && t.agentId === agent.agentId);
}

export function nodeChassis(state: WorldState, nodeId: string): AgentUnit[] {
  return Object.values(state.agents).filter((a) => a.nodeId === nodeId && holdsSlot(state, a));
}

export function summarizeChassis(agent: AgentUnit): ChassisSummary {
  return {
    unit_id: agent.agentId,
    callsign: agent.callsign,
    loadout: agent.loadout,
    lifecycle: agent.lifecycleState,
    battery_pct: Math.round((agent.chassis.batteryKwh / agent.chassis.batteryMaxKwh) * 100),
    hull_pct: Math.round(agent.chassis.hullPct),
  };
}

function foundryPctForTier(tier: 0 | 1 | 2 | 3): number {
  if (tier === 3) return 60;
  return tier === 2 ? 35 : 0;
}

export function buildNodeOverview(state: WorldState, nodeId: string): NodeOverview {
  const agents = nodeChassis(state, nodeId);
  return {
    node_id: nodeId,
    max_units: MAX_UNITS_PER_NODE,
    foundry_priority_pct: foundryPctForTier(findNodeBestShelterTier(state, nodeId)),
    units: agents.map((a) => ({ ...summarizeChassis(a), hard_constraints: a.orders.hardConstraints, priorities: a.orders.priorities, inventory: a.inventory })),
  };
}

function readOrder(payload: JsonRecord, key: string, fallback: string): string | null {
  const text = readString(payload, key)?.trim() || fallback;
  return text.length <= MAX_ORDER_CHARS ? text : null;
}

function parseDeploy(payload: JsonRecord): DeployRequest | DeployError {
  const loadout = LOADOUTS.find((l) => l === readString(payload, "loadout"));
  if (!loadout) return "invalid_loadout";
  const callsign = readString(payload, "callsign")?.trim() || undefined;
  if (callsign && (!CALLSIGN_PATTERN.test(callsign) || hasAbuse(callsign))) return "invalid_callsign";
  const safetyRule = readOrder(payload, "safety_rule", DEFAULT_SAFETY_RULE);
  const mission = readOrder(payload, "mission", DEFAULT_MISSION);
  if (safetyRule === null || mission === null) return "invalid_orders";
  return { loadout, callsign, safetyRule, mission };
}

function landingHex(state: WorldState): string {
  const home = state.cells[state.landingCorridorH3];
  if (home && !home.isWater) return home.h3Index;
  return Object.values(state.cells).find((c) => !c.isWater)?.h3Index ?? state.landingCorridorH3;
}

function isCallsignTaken(state: WorldState, callsign: string): boolean {
  const wanted = callsign.toLowerCase();
  return Object.values(state.agents).some((a) => a.callsign.toLowerCase() === wanted);
}

function createChassis(state: WorldState, catalogue: CatalogueData, sponsorId: string, request: DeployRequest): AgentUnit {
  const nextNum = Object.keys(state.agents).length + 1;
  const suffix = String(nextNum).padStart(2, "0");
  return createAgentUnit({
    agentId: `unit-${suffix}`,
    nodeId: sponsorNodeId(sponsorId),
    serialNumber: `OF-MK1-${String(100 + nextNum)}`,
    callsign: request.callsign ?? `${request.loadout.slice(0, 5)}-${suffix}`,
    sponsorOperatorTag: maskSponsorOperatorTag(sponsorId),
    modelId: "mcp:external",
    loadout: request.loadout,
    h3Index: landingHex(state),
    catalogue,
    orders: { hardConstraints: [request.safetyRule], priorities: [request.mission] },
  });
}

/** Checks a deploy request and builds the chassis; the kernel puts it on the surface. */
export function prepareChassis(state: WorldState, catalogue: CatalogueData, sponsorId: string, payload: JsonRecord): DeployResult {
  if (nodeChassis(state, sponsorNodeId(sponsorId)).length >= MAX_UNITS_PER_NODE) {
    return { ok: false, error: "unit_limit_reached", status: 409 };
  }
  const request = parseDeploy(payload);
  if (typeof request === "string") return { ok: false, error: request, status: 400 };
  if (request.callsign && isCallsignTaken(state, request.callsign)) {
    return { ok: false, error: "callsign_taken", status: 409 };
  }
  return { ok: true, agent: createChassis(state, catalogue, sponsorId, request) };
}
