import {
  addMaterial,
  emitEvent,
  markDirtyAgent,
  markDirtyCell,
} from "../helpers/state-utils";
import type {
  DomainEvent,
  H3Index,
  MaterialRecord,
  StructureInstance,
  WorldState,
} from "../types/index";
import type { HabitableNodeStats } from "./territory-and-charter";

interface MilestoneSpec {
  readonly id: string;
  readonly precisionParts: number;
  readonly neutralizerChem: number;
}

const MILESTONES: Readonly<Record<string, MilestoneSpec>> = {
  green_1: { id: "green_1", precisionParts: 1, neutralizerChem: 40 },
  cluster_3: { id: "cluster_3", precisionParts: 2, neutralizerChem: 60 },
  cluster_7: { id: "cluster_7", precisionParts: 3, neutralizerChem: 100 },
  relay_online: { id: "relay_online", precisionParts: 1, neutralizerChem: 20 },
  vault_stabilized: { id: "vault_stabilized", precisionParts: 2, neutralizerChem: 40 },
  joint_compact: { id: "joint_compact", precisionParts: 2, neutralizerChem: 50 },
};

export function findNodeBestShelterTier(state: WorldState, nodeId: string): 0 | 1 | 2 | 3 {
  let best: 0 | 1 | 2 | 3 = 0;
  for (const s of Object.values(state.structures)) {
    if (s.ownerNodeId !== nodeId || s.status !== "OPERATIONAL" || s.template !== "shelter_repair_bay") {
      continue;
    }
    if (s.tier > best) {
      best = s.tier;
    }
  }
  return best;
}

export function findNodeAnchorHex(state: WorldState, nodeId: string): H3Index {
  let best: StructureInstance | null = null;
  for (const s of Object.values(state.structures)) {
    if (s.ownerNodeId !== nodeId || s.status !== "OPERATIONAL" || s.template !== "shelter_repair_bay") {
      continue;
    }
    if (!best || s.tier > best.tier) {
      best = s;
    }
  }
  return best ? best.h3Index : state.landingCorridorH3;
}

export function evaluateEqMilestones(
  state: WorldState,
  stats: {
    byNode: Record<string, HabitableNodeStats>;
    byGridTag: Record<string, HabitableNodeStats>;
  },
  events: DomainEvent[],
): void {
  const awarded = state.awardedMilestones ?? {};
  state.awardedMilestones = awarded;
  const jointNodes = findJointCompactNodes(state);

  for (const [nodeId, nodeStats] of Object.entries(stats.byNode)) {
    const existing = awarded[nodeId] ?? [];
    const earned = determineEarnedMilestones(state, nodeId, nodeStats, stats.byGridTag, jointNodes);
    for (const id of earned) {
      if (existing.includes(id)) {
        continue;
      }
      const spec = MILESTONES[id];
      if (!spec) {
        continue;
      }
      existing.push(id);
      awarded[nodeId] = existing;
      dispatchEqReward(state, nodeId, spec, events);
    }
  }
}

function findJointCompactNodes(state: WorldState): Set<string> {
  const byTag: Record<string, Set<string>> = {};
  for (const s of Object.values(state.structures)) {
    if (s.status !== "OPERATIONAL" || !s.gridTag) {
      continue;
    }
    const set = byTag[s.gridTag] ?? new Set<string>();
    set.add(s.ownerNodeId);
    byTag[s.gridTag] = set;
  }
  const qualified = new Set<string>();
  for (const nodes of Object.values(byTag)) {
    if (nodes.size >= 2) {
      for (const n of nodes) {
        qualified.add(n);
      }
    }
  }
  return qualified;
}

function determineEarnedMilestones(
  state: WorldState,
  nodeId: string,
  nodeStats: HabitableNodeStats,
  byGridTag: Record<string, HabitableNodeStats>,
  jointNodes: Set<string>,
): string[] {
  const unit = Object.values(state.agents).find((a) => a.nodeId === nodeId && a.gridTag);
  const merged = (unit?.gridTag ? byGridTag[unit.gridTag] : undefined) ?? nodeStats;
  const earned: string[] = [];
  if (merged.greenHexCount >= 1) earned.push("green_1");
  if (merged.largestCluster >= 3) earned.push("cluster_3");
  if (merged.largestCluster >= 7) earned.push("cluster_7");
  if (hasOperationalTemplate(state, nodeId, "radio_relay")) earned.push("relay_online");
  if (hasStabilizedVault(state, nodeId)) earned.push("vault_stabilized");
  if (jointNodes.has(nodeId)) earned.push("joint_compact");
  return earned;
}

function hasOperationalTemplate(state: WorldState, nodeId: string, template: string): boolean {
  return Object.values(state.structures).some(
    (s) => s.ownerNodeId === nodeId && s.status === "OPERATIONAL" && s.template === template,
  );
}

function hasStabilizedVault(state: WorldState, nodeId: string): boolean {
  return Object.values(state.structures).some((s) => {
    if (s.ownerNodeId !== nodeId || s.status !== "OPERATIONAL") {
      return false;
    }
    const cell = state.cells[s.h3Index];
    return Boolean(
      cell?.poi?.type === "bio_vault" &&
        cell.poi.intactCryoCore &&
        (s.template === "sensor_mast" || s.template === "shelter_repair_bay" || s.template === "seed_bed"),
    );
  });
}

function dispatchEqReward(
  state: WorldState,
  nodeId: string,
  spec: MilestoneSpec,
  events: DomainEvent[],
): void {
  const anchorH3 = findNodeAnchorHex(state, nodeId);
  const anchor = state.cells[anchorH3];
  if (anchor) {
    const reward: MaterialRecord = {
      precision_parts: spec.precisionParts,
      neutralizer_chem: spec.neutralizerChem,
    };
    addMaterial(anchor.groundItems, "precision_parts", reward.precision_parts ?? 0);
    addMaterial(anchor.groundItems, "neutralizer_chem", reward.neutralizer_chem ?? 0);
    if (!anchor.poi) {
      anchor.poi = { type: "supply_drop_pod", precisionPartsCache: spec.precisionParts };
    }
    markDirtyCell(state, anchor.h3Index);
  }
  for (const unit of Object.values(state.agents)) {
    if (unit.nodeId === nodeId && unit.lifecycleState !== "DESTROYED") {
      unit.uplinkQuota.dailyTurnsCap += 15;
      markDirtyAgent(state, unit.agentId);
    }
  }
  emitEvent(state, events, {
    type: "EQA_DISPATCH",
    h3Index: anchorH3,
    summary: `[EQA ORBITAL FOUNDRY DISPATCH // AUTOMATED ALLOCATION] NODE:${nodeId} milestone ${spec.id} verified — Resupply Pod released (precision_parts:${spec.precisionParts}, neutralizer_chem:${spec.neutralizerChem}kg); uplink allocation +15`,
    data: { nodeId, milestoneId: spec.id, precisionParts: spec.precisionParts, neutralizerChem: spec.neutralizerChem },
  });
}
