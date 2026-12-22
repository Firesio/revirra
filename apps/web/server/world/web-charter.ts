/** Charter standings for spectators: living land, compacts, milestones and the global beacon feed. */

import type { ChronicleView, CompactView, GlobalFeedItem, NodeMilestoneView, WorldView } from "@revirra/contract";
import { CELL_AREA_KM2, type AgentUnit, type WorldState, type computeHabitableStats } from "@revirra/kernel";
import type { ObserverLog } from "./observer-log.ts";
import { publicText } from "./public-text.ts";
import { epochLabel } from "./viewer-text.ts";

const TERRITORY_PALETTE = [
  "#38bdf8",
  "#34d399",
  "#fbbf24",
  "#fb7185",
  "#a78bfa",
  "#2dd4bf",
  "#f97316",
  "#60a5fa",
] as const;

const MILESTONE_LABELS: Readonly<Record<string, string>> = {
  green_1: "First Living Ground",
  cluster_3: "Living Cluster of 3",
  cluster_7: "Biosphere Reserve of 7",
  relay_online: "Regional Relay Online",
  vault_stabilized: "Bio-Vault Stabilized",
  joint_compact: "Joint Compact Established",
};

export function nodeTerritoryColor(nodeId: string): string {
  let hash = 0;
  for (let i = 0; i < nodeId.length; i += 1) {
    hash = (hash * 31 + nodeId.charCodeAt(i)) >>> 0;
  }
  return TERRITORY_PALETTE[hash % TERRITORY_PALETTE.length] ?? "#38bdf8";
}

export type HabitableStats = ReturnType<typeof computeHabitableStats>;

function buildGlobalFeed(state: WorldState, log: ObserverLog): GlobalFeedItem[] {
  const out: GlobalFeedItem[] = [];
  const beacons = log.transmissions
    .filter((t) => t.scope === "orbital_beacon" || t.channel === "CH-00")
    .slice(-20);
  for (let i = beacons.length - 1; i >= 0; i -= 1) {
    const t = beacons[i];
    if (!t) continue;
    const nodeId = state.agents[t.fromUnitId]?.nodeId ?? "unknown-node";
    out.push({
      id: `beacon-${String(t.subtick)}-${String(i)}`,
      epochLabel: epochLabel(t.epochMin),
      nodeId,
      callsign: t.fromCallsign,
      message: publicText(t.message),
    });
  }
  return out;
}

/** A shared name takes two: one node's own tag is no compact. */
function buildCompacts(byGridTag: HabitableStats["byGridTag"]): CompactView[] {
  return Object.values(byGridTag)
    .filter((entry) => entry.nodeIds.length >= 2)
    .sort((a, b) => b.habitableKm2 - a.habitableKm2 || b.nodeIds.length - a.nodeIds.length)
    .map((entry) => ({
      gridTag: publicText(entry.id),
      nodeIds: [...entry.nodeIds],
      habitableKm2: entry.habitableKm2,
    }));
}

function buildNodeMilestones(state: WorldState): NodeMilestoneView[] {
  const awarded = state.awardedMilestones ?? {};
  const out: NodeMilestoneView[] = [];
  for (const [nodeId, earned] of Object.entries(awarded)) {
    for (const { id, epochMin } of earned) {
      out.push({
        nodeId,
        id,
        label: MILESTONE_LABELS[id] ?? id.replace(/_/g, " "),
        epochLabel: epochLabel(epochMin),
      });
    }
  }
  return out;
}

export function buildCharterFields(state: WorldState, log: ObserverLog, stats: HabitableStats): Pick<WorldView, "habitableKm2" | "compacts" | "nodeMilestones" | "globalFeed"> {
  const revivedGreenHexes = Object.values(state.cells).filter((c) => c.isGreenHex).length;
  const nodeKm2Sum = Object.values(stats.byNode).reduce((s, n) => s + n.habitableKm2, 0);
  const habitableKm2 = Number(Math.max(nodeKm2Sum, revivedGreenHexes * CELL_AREA_KM2).toFixed(2));
  return {
    habitableKm2,
    compacts: buildCompacts(stats.byGridTag),
    nodeMilestones: buildNodeMilestones(state),
    globalFeed: buildGlobalFeed(state, log),
  };
}

function countRefusals(units: readonly AgentUnit[]): number {
  let count = 0;
  for (const u of units) {
    for (const d of u.directives) {
      if (d.acknowledged && (d.acknowledged.status === "DECLINE" || d.acknowledged.status === "MODIFY")) {
        count += 1;
      }
    }
  }
  return count;
}

function pickStandingTitle(input: {
  habitableKm2: number;
  hasCompact: boolean;
  cleanRun: boolean;
}): string {
  if (input.habitableKm2 >= 2 * CELL_AREA_KM2) return "Biosphere Architect";
  if (input.hasCompact) return "Coalition Broker";
  if (input.cleanRun && input.habitableKm2 > 0) return "Clean Steward";
  return "Iron Pragmatist";
}

export function buildMultiAxisStandings(state: WorldState, stats: HabitableStats): ChronicleView["nodeStandings"][number][] {
  const byNode = new Map<string, AgentUnit[]>();
  for (const a of Object.values(state.agents)) {
    const list = byNode.get(a.nodeId) ?? [];
    list.push(a);
    byNode.set(a.nodeId, list);
  }
  const rows: (ChronicleView["nodeStandings"][number] & { habitableKm2: number })[] = [];
  for (const [nodeId, units] of byNode.entries()) {
    const nodeStat = stats.byNode[nodeId];
    const habitableKm2 = nodeStat?.habitableKm2 ?? 0;
    const refusals = countRefusals(units);
    const hasSlag = Object.values(state.structures).some((s) => s.ownerNodeId === nodeId && s.template === "slag_burner");
    const cleanRun = !hasSlag && units.every((u) => u.lifecycleState !== "DESTROYED");
    const hasCompact = units.some((u) => Boolean(u.gridTag) && (stats.byGridTag[u.gridTag ?? ""]?.nodeIds.length ?? 0) >= 2);
    const nodeLabel = units[0]?.sponsorOperatorTag ?? nodeId;
    rows.push({
      nodeLabel,
      refusals,
      title: pickStandingTitle({ habitableKm2, hasCompact, cleanRun }),
      habitableKm2,
      cleanRun,
    });
  }
  return rows.sort((a, b) => b.habitableKm2 - a.habitableKm2);
}
