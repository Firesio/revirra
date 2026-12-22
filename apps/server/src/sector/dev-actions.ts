/**
 * Helper for spawning a new autonomous MK-I unit via `/api/sponsor/deploy` (or localhost dev bypass)
 * without inflating `real-kernel-adapter.ts` past the 400-line ESLint limit.
 */

import { createAgentUnit, type AgentUnit, type CatalogueData, type LoadoutId, type WorldState } from "@revirra/kernel";
import type { JsonRecord } from "../cf-types.ts";
import { readString } from "../util.ts";

const VALID_LOADOUTS: ReadonlySet<string> = new Set(["EXTRACTOR", "HAULER", "BUILDER", "SURVEYOR"]);

function pickLoadout(raw: string | undefined): LoadoutId {
  if (raw && VALID_LOADOUTS.has(raw)) {
    if (raw === "EXTRACTOR" || raw === "HAULER" || raw === "BUILDER" || raw === "SURVEYOR") {
      return raw;
    }
  }
  return "EXTRACTOR";
}

function findLandingHex(state: WorldState, preferred?: string): string {
  const prefCell = preferred ? state.cells[preferred] : undefined;
  if (prefCell && !prefCell.isWater) return prefCell.h3Index;
  const homeCell = state.cells[state.landingCorridorH3];
  if (homeCell && !homeCell.isWater) return homeCell.h3Index;
  const firstLand = Object.values(state.cells).find((c) => !c.isWater);
  return firstLand?.h3Index ?? state.landingCorridorH3;
}

export function spawnSponsorUnit(
  state: WorldState,
  catalogue: CatalogueData,
  sponsorId: string,
  payload: JsonRecord,
): AgentUnit {
  const nextNum = Object.keys(state.agents).length + 1;
  const suffix = String(nextNum).padStart(2, "0");
  const loadout = pickLoadout(readString(payload, "loadout"));
  const callsign = readString(payload, "callsign") ?? `${loadout.slice(0, 5)}-${suffix}`;
  const unitId = `unit-${suffix}`;
  const rank0 = readString(payload, "rank0") ?? "Preserve chassis integrity; halt exposed ops below 15% battery.";
  const rank1 = readString(payload, "rank1") ?? "Recover clean power parts and revive soil ecosystems.";
  const rawMode = readString(payload, "hosting_mode");
  const controlMode = rawMode === "house" ? "house" : rawMode === "link" ? "link_cli" : "mcp";
  const modelId = rawMode === "house" ? "house:@cf/meta/llama-3.1-8b-instruct" : rawMode === "link" ? "link:external" : "mcp:external";
  const h3Index = findLandingHex(state, readString(payload, "h3_index"));
  const agent = createAgentUnit({
    agentId: unitId,
    serialNumber: `OF-MK1-${String(100 + nextNum)}`,
    callsign,
    sponsorOperatorTag: `Operator ${sponsorId}`,
    controlMode,
    modelId,
    loadout,
    h3Index,
    catalogue,
    orders: { hardConstraints: [rank0], priorities: [rank1] },
  });
  state.agents[unitId] = agent;
  state.dirtyAgents.push(unitId);
  return agent;
}
