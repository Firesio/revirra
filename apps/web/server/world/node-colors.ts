/** One colour per node, so that two of them never look like one. */

import type { WorldState } from "@revirra/kernel";

/** Eight hues far apart, with no two blues or greens among them. */
const FIRST = ["#38bdf8", "#a3e635", "#facc15", "#fb7185", "#a78bfa", "#2dd4bf", "#f97316", "#e2e8f0"] as const;
/** Closer to one of those: given out only when all of them are taken. */
const LATER = ["#b08968", "#16a34a", "#fde68a", "#e879f9"] as const;

function firstChoice(nodeId: string): number {
  let hash = 0;
  for (let i = 0; i < nodeId.length; i += 1) hash = (hash * 31 + nodeId.charCodeAt(i)) >>> 0;
  return hash % FIRST.length;
}

/** Whoever came first keeps its colour; a later node whose colour is taken gets the next free one. */
export function nodeColors(state: WorldState): (nodeId: string) => string {
  const chosen = new Map<string, string>();
  for (const nodeId of new Set(Object.values(state.agents).map((a) => a.nodeId))) {
    const first = firstChoice(nodeId);
    const taken = new Set(chosen.values());
    const wanted = [...FIRST.slice(first), ...FIRST.slice(0, first), ...LATER];
    chosen.set(nodeId, wanted.find((color) => !taken.has(color)) ?? FIRST[first] ?? FIRST[0]);
  }
  return (nodeId) => chosen.get(nodeId) ?? FIRST[firstChoice(nodeId)] ?? FIRST[0];
}
