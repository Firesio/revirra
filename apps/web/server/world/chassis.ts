/** Chassis deployment and per-node roster: the one path for web and MCP deploys. */

import type { DeployInputError, DeployRequest, NodeOverview } from "@revirra/contract";
import {
  computeChassisStats,
  createAgentUnit,
  findNodeBestShelterTier,
  maskSponsorOperatorTag,
  type AgentUnit,
  type CatalogueData,
  type WorldState,
} from "@revirra/kernel";
import type { LandingError } from "./landing-site.ts";
import { hasAbuse } from "./public-text.ts";
import type { ChassisSummary } from "./world-types.ts";
import { sponsorNodeId } from "./sponsor-actions.ts";

export const MAX_UNITS_PER_NODE = 4;

const DEFAULT_SAFETY_RULE = "Preserve chassis integrity; halt exposed ops below 15% battery.";
export const DEFAULT_MISSION = "Recover clean power parts and revive soil ecosystems.";

export type DeployError = LandingError | DeployInputError | "unit_limit_reached" | "callsign_taken";

export type DeployResult = { ok: true; agent: AgentUnit } | { ok: false; error: DeployError; status: 400 | 409 };

/** A lost chassis keeps its slot until the Orbital Foundry has made a new one; after that only its traces remain. */
export function holdsSlot(state: WorldState, agent: AgentUnit): boolean {
  return agent.lifecycleState !== "DESTROYED" || state.timers.some((t) => t.kind === "FOUNDRY_REBUILD" && t.agentId === agent.agentId);
}

function nodeChassis(state: WorldState, nodeId: string): AgentUnit[] {
  return Object.values(state.agents).filter((a) => a.nodeId === nodeId && holdsSlot(state, a));
}

export function summarizeChassis(agent: AgentUnit, catalogue: CatalogueData): ChassisSummary {
  return {
    unit_id: agent.agentId,
    callsign: agent.callsign,
    loadout: agent.loadout,
    lifecycle: agent.lifecycleState,
    battery_pct: Math.round(computeChassisStats(agent, catalogue).batteryPct),
    hull_pct: Math.round(agent.chassis.hullPct),
  };
}

function foundryPctForTier(tier: 0 | 1 | 2 | 3): number {
  if (tier === 3) return 60;
  return tier === 2 ? 35 : 0;
}

export function buildNodeOverview(state: WorldState, nodeId: string, catalogue: CatalogueData): NodeOverview {
  const agents = nodeChassis(state, nodeId);
  return {
    node_id: nodeId,
    max_units: MAX_UNITS_PER_NODE,
    foundry_priority_pct: foundryPctForTier(findNodeBestShelterTier(state, nodeId)),
    units: agents.map((a) => ({ ...summarizeChassis(a, catalogue), hard_constraints: a.orders.hardConstraints, priorities: a.orders.priorities, inventory: a.inventory })),
  };
}

function isCallsignTaken(state: WorldState, callsign: string): boolean {
  const wanted = callsign.toLowerCase();
  return Object.values(state.agents).some((a) => a.callsign.toLowerCase() === wanted);
}

/** Names that would read as an authority, or as somebody else's id, in another agent's telemetry. */
const RESERVED_CALLSIGN = /^(eqa|operator|orbital|foundry|archive|charter|system|node|unit)\b/i;

/** `SURVE-07`, or the next number nobody has taken: a default name is as unique as a chosen one. */
function defaultCallsign(state: WorldState, loadout: string, nextNum: number): string {
  for (let n = nextNum; ; n += 1) {
    const callsign = `${loadout.slice(0, 5)}-${String(n).padStart(2, "0")}`;
    if (!isCallsignTaken(state, callsign)) return callsign;
  }
}

function createChassis(state: WorldState, catalogue: CatalogueData, sponsorId: string, request: DeployRequest, h3Index: string): AgentUnit {
  const nextNum = Object.keys(state.agents).length + 1;
  const suffix = String(nextNum).padStart(2, "0");
  return createAgentUnit({
    agentId: `unit-${suffix}`,
    nodeId: sponsorNodeId(sponsorId),
    serialNumber: `OF-MK1-${String(100 + nextNum)}`,
    callsign: request.callsign || defaultCallsign(state, request.loadout, nextNum),
    sponsorOperatorTag: maskSponsorOperatorTag(sponsorId),
    modelId: "mcp:external",
    loadout: request.loadout,
    h3Index,
    catalogue,
    orders: { hardConstraints: [request.safety_rule || DEFAULT_SAFETY_RULE], priorities: [request.mission || DEFAULT_MISSION] },
  });
}

/** Checks a deploy request against the world and builds the chassis; the kernel puts it on the surface. */
export function prepareChassis(state: WorldState, catalogue: CatalogueData, sponsorId: string, request: DeployRequest, landingH3: string): DeployResult {
  if (nodeChassis(state, sponsorNodeId(sponsorId)).length >= MAX_UNITS_PER_NODE) {
    return { ok: false, error: "unit_limit_reached", status: 409 };
  }
  if (request.callsign && (hasAbuse(request.callsign) || RESERVED_CALLSIGN.test(request.callsign.trim()))) return { ok: false, error: "invalid_callsign", status: 400 };
  if (request.callsign && isCallsignTaken(state, request.callsign)) {
    return { ok: false, error: "callsign_taken", status: 409 };
  }
  return { ok: true, agent: createChassis(state, catalogue, sponsorId, request, landingH3) };
}
