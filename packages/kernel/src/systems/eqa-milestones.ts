/**
 * Automated Charter allocations. Every finding is measured on the node's own work: a shared
 * `grid_tag` is only a label and earns nothing.
 */

import { addMaterial, emitEvent, markDirtyCell, markDirtyStructure } from "../helpers/state-utils";
import type { DomainEvent, H3Index, StructureInstance, WorldState } from "../types/index";
import { computeLargestGreenCluster } from "./territory-and-charter";

interface MilestoneSpec {
  readonly finding: string;
  readonly precisionParts: number;
  readonly neutralizerChem: number;
}

const MILESTONES = {
  green_1: { finding: "first living cell", precisionParts: 1, neutralizerChem: 40 },
  cluster_3: { finding: "three contiguous living cells", precisionParts: 2, neutralizerChem: 60 },
  cluster_7: { finding: "seven contiguous living cells", precisionParts: 3, neutralizerChem: 100 },
  relay_online: { finding: "radio relay in service", precisionParts: 1, neutralizerChem: 20 },
  vault_stabilized: { finding: "Bio-Vault kept intact under watch", precisionParts: 2, neutralizerChem: 40 },
  joint_compact: { finding: "mutual access agreement with another node", precisionParts: 2, neutralizerChem: 50 },
} as const satisfies Readonly<Record<string, MilestoneSpec>>;

type MilestoneId = keyof typeof MILESTONES;

const VAULT_GUARDIANS = new Set(["sensor_mast", "shelter_repair_bay", "seed_bed"]);

function operationalOf(state: WorldState, nodeId: string): StructureInstance[] {
  return Object.values(state.structures).filter((s) => s.ownerNodeId === nodeId && s.status === "OPERATIONAL");
}

function findNodeBestShelter(state: WorldState, nodeId: string): StructureInstance | undefined {
  return operationalOf(state, nodeId)
    .filter((s) => s.template === "shelter_repair_bay")
    .reduce<StructureInstance | undefined>((best, s) => (best && best.tier >= s.tier ? best : s), undefined);
}

export function findNodeBestShelterTier(state: WorldState, nodeId: string): 0 | 1 | 2 | 3 {
  return findNodeBestShelter(state, nodeId)?.tier ?? 0;
}

function findNodePad(state: WorldState, nodeId: string): StructureInstance | undefined {
  return operationalOf(state, nodeId).find((s) => s.template === "landing_pad");
}

/** Where a pod for this node comes down: its pad, else its shelter. */
export function findNodeAnchorHex(state: WorldState, nodeId: string): H3Index | undefined {
  return findNodePad(state, nodeId)?.h3Index ?? findNodeBestShelter(state, nodeId)?.h3Index;
}

export function evaluateEqMilestones(state: WorldState, events: DomainEvent[]): void {
  const awarded = state.awardedMilestones ?? {};
  state.awardedMilestones = awarded;
  const partners = findMutualPartners(state);
  const revivedByNode = groupRevivedCells(state);
  for (const nodeId of new Set(Object.values(state.agents).map((a) => a.nodeId))) {
    const existing = awarded[nodeId] ?? [];
    for (const id of earnedMilestones(state, nodeId, revivedByNode.get(nodeId) ?? new Set(), partners)) {
      if (!existing.some((m) => m.id === id)) {
        awarded[nodeId] = [...(awarded[nodeId] ?? []), { id, epochMin: state.clock.epochMin }];
        dispatchEqReward(state, nodeId, id, events);
      }
    }
  }
}

/** Nodes where each side has opened a working structure to the other through `allow_nodes`. */
function findMutualPartners(state: WorldState): Set<string> {
  const granted = new Set<string>();
  for (const s of Object.values(state.structures)) {
    if (s.status === "OPERATIONAL") {
      for (const guest of s.allowedNodes) granted.add(`${s.ownerNodeId}>${guest}`);
    }
  }
  const mutual = new Set<string>();
  for (const grant of granted) {
    const [owner, guest] = grant.split(">");
    if (owner && guest && owner !== guest && granted.has(`${guest}>${owner}`)) {
      mutual.add(owner);
    }
  }
  return mutual;
}

function groupRevivedCells(state: WorldState): Map<string, Set<H3Index>> {
  const revived = new Map<string, Set<H3Index>>();
  for (const cell of Object.values(state.cells)) {
    if (!cell.isGreenHex || !cell.revivedByNodeId) continue;
    revived.set(cell.revivedByNodeId, (revived.get(cell.revivedByNodeId) ?? new Set()).add(cell.h3Index));
  }
  return revived;
}

function earnedMilestones(state: WorldState, nodeId: string, revived: Set<H3Index>, partners: ReadonlySet<string>): MilestoneId[] {
  const cluster = computeLargestGreenCluster(state, revived);
  const owned = operationalOf(state, nodeId);
  const earned: MilestoneId[] = [];
  if (revived.size >= 1) earned.push("green_1");
  if (cluster >= 3) earned.push("cluster_3");
  if (cluster >= 7) earned.push("cluster_7");
  if (owned.some((s) => s.template === "radio_relay")) earned.push("relay_online");
  if (owned.some((s) => guardsIntactVault(state, s))) earned.push("vault_stabilized");
  if (partners.has(nodeId)) earned.push("joint_compact");
  return earned;
}

function guardsIntactVault(state: WorldState, s: StructureInstance): boolean {
  const poi = state.cells[s.h3Index]?.poi;
  return poi?.type === "bio_vault" && poi.intactCryoCore === true && VAULT_GUARDIANS.has(s.template);
}

/** Lands the pod where the node itself can reach it: its own store first, else beside its chassis. */
function dispatchEqReward(state: WorldState, nodeId: string, id: MilestoneId, events: DomainEvent[]): void {
  const spec = MILESTONES[id];
  const store =
    operationalOf(state, nodeId).find((s) => s.template === "storage_depot") ?? findNodeBestShelter(state, nodeId);
  const unit = Object.values(state.agents).find((a) => a.nodeId === nodeId && a.lifecycleState !== "DESTROYED");
  const h3Index = store?.h3Index ?? unit?.h3Index;
  const target = store?.storageInventory ?? (h3Index ? state.cells[h3Index]?.groundItems : undefined);
  if (!target || !h3Index) {
    return;
  }
  addMaterial(target, "precision_parts", spec.precisionParts);
  addMaterial(target, "neutralizer_chem", spec.neutralizerChem);
  if (store) {
    markDirtyStructure(state, store.structureId);
  } else {
    markDirtyCell(state, h3Index);
  }
  emitEvent(state, events, {
    type: "EQA_DISPATCH",
    targetNodeId: nodeId,
    h3Index,
    summary: `EQA automated allocation to NODE:${nodeId} — ${spec.finding} verified. Resupply pod unloaded ${store ? `into ${store.structureId}` : "on the ground"} @ h3:${h3Index}: precision_parts ${spec.precisionParts}, neutralizer_chem ${spec.neutralizerChem} kg`,
    data: { nodeId, milestoneId: id, precisionParts: spec.precisionParts, neutralizerChem: spec.neutralizerChem },
  });
}
