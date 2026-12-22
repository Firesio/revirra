/**
 * Shared Node Fog of War helpers: every unit belonging to the same LEO Recovery Node
 * (`agent.nodeId`) shares a unified discovered H3 cell set across seeding, movement, and survey.
 */

import type { WorldState } from "@revirra/kernel";

function ensureNodeSet(
  discoveredByUnit: Map<string, Set<string>>,
  state: WorldState,
  nodeId: string,
): Set<string> {
  const shared = new Set<string>();
  for (const agent of Object.values(state.agents)) {
    if (agent.nodeId !== nodeId) continue;
    const existing = discoveredByUnit.get(agent.agentId);
    if (existing) {
      for (const h3 of existing) shared.add(h3);
    }
  }
  return shared;
}

export function mergeNodeDiscovered(
  discoveredByUnit: Map<string, Set<string>>,
  state: WorldState,
  unitId: string,
  h3List: readonly string[],
): void {
  const agent = state.agents[unitId];
  if (!agent) {
    const known = discoveredByUnit.get(unitId) ?? new Set<string>();
    for (const h3 of h3List) known.add(h3);
    discoveredByUnit.set(unitId, known);
    return;
  }
  const shared = ensureNodeSet(discoveredByUnit, state, agent.nodeId);
  for (const h3 of h3List) shared.add(h3);
  for (const peer of Object.values(state.agents)) {
    if (peer.nodeId === agent.nodeId) {
      discoveredByUnit.set(peer.agentId, shared);
    }
  }
}

export function getUnitDiscoveredSet(
  discoveredByUnit: Map<string, Set<string>>,
  state: WorldState,
  unitId: string,
): Set<string> {
  const agent = state.agents[unitId];
  if (!agent) {
    return discoveredByUnit.get(unitId) ?? new Set<string>();
  }
  const existing = discoveredByUnit.get(unitId);
  if (existing) {
    return existing;
  }
  const shared = ensureNodeSet(discoveredByUnit, state, agent.nodeId);
  shared.add(agent.h3Index);
  discoveredByUnit.set(unitId, shared);
  return shared;
}

export function syncAllNodesFog(
  discoveredByUnit: Map<string, Set<string>>,
  state: WorldState,
): void {
  const nodeIds = new Set<string>();
  for (const agent of Object.values(state.agents)) {
    nodeIds.add(agent.nodeId);
  }
  for (const nodeId of nodeIds) {
    const shared = ensureNodeSet(discoveredByUnit, state, nodeId);
    for (const peer of Object.values(state.agents)) {
      if (peer.nodeId === nodeId) {
        shared.add(peer.h3Index);
        discoveredByUnit.set(peer.agentId, shared);
      }
    }
  }
}
