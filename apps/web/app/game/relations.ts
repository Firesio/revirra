/** Who has dealt with whom: the record of two nodes, and the latest they said and handed each other, side by side. */

import type { Talk } from "./talk.js";
import type { RelationView } from "./types.js";

export interface Pair {
  readonly id: string;
  readonly nodeIds: readonly string[];
  readonly relation: RelationView | undefined;
  /** Newest first. */
  readonly talks: readonly Talk[];
}

const keyOf = (nodeIds: readonly string[]): string => [...nodeIds].sort().join("+");

const hasDeeds = ({ relation }: Pair): boolean => relation !== undefined && (relation.trades > 0 || relation.acts.length > 0);

/** Whoever did something for or to each other comes before those who only talked, the latest first. A talk among three stands for itself. */
export function pairsOf(relations: readonly RelationView[], talks: readonly Talk[]): readonly Pair[] {
  const between = talks.filter((t) => t.kind === "between").sort((a, b) => b.lastMin - a.lastMin);
  const known = new Map(relations.map((r) => [keyOf(r.nodeIds), r]));
  const talked = [...new Set(between.map((t) => keyOf(t.nodeIds)))];
  const silent = [...known.keys()].filter((key) => !talked.includes(key));
  const pairs = [...talked, ...silent].map((key) => {
    const own = between.filter((t) => keyOf(t.nodeIds) === key); const relation = known.get(key);
    return { id: key, nodeIds: relation?.nodeIds ?? own[0]?.nodeIds ?? [], relation, talks: own };
  });
  return [...pairs.filter(hasDeeds), ...pairs.filter((p) => !hasDeeds(p))];
}

type Act = RelationView["acts"][number];

const often = (n: number): string => (n === 1 ? "once" : n === 2 ? "twice" : `${String(n)} times`);

function actLine({ act, times }: Act, by: string, other: string): string {
  switch (act) {
    case "gift": return `${by} gave ${other} something for nothing ${often(times)}.`;
    case "taken": return `${by} took what ${other} had left or stored ${often(times)}.`;
    case "woken": return `${by} woke a robot of ${other} that lay without power ${often(times)}.`;
    case "harm": return `${by} damaged what ${other} built ${often(times)}.`;
  }
}

/** What they have been to each other so far, one sentence for each kind of thing they did. */
export function relationLines({ nodeIds, trades, talks, acts }: RelationView, nameOf: (nodeId: string) => string): readonly string[] {
  const [a = "", b = ""] = nodeIds;
  const lines = [...(trades > 0 ? [`They traded ${often(trades)}.`] : []), ...acts.map((act) => actLine(act, nameOf(act.byNodeId), nameOf(act.byNodeId === a ? b : a)))];
  if (lines.length > 0) return lines;
  return [talks > 0 ? "They have only talked so far." : "They know of each other."];
}
