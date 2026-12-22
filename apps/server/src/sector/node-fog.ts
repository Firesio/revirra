/** Charted cells, shared by every chassis of one LEO Recovery Node. */

import type { WorldState } from "@revirra/kernel";
import { isRecord } from "../util.ts";
import { stringsOf } from "./observer-log.ts";

export class NodeFog {
  private readonly byNode = new Map<string, Set<string>>();

  /** Accepts the persisted record, keyed by node or (older sectors) by chassis. */
  static restore(raw: unknown, state: WorldState): NodeFog {
    const fog = new NodeFog();
    for (const [key, cells] of Object.entries(isRecord(raw) ? raw : {})) fog.reveal(state.agents[key]?.nodeId ?? key, stringsOf(cells));
    for (const agent of Object.values(state.agents)) fog.reveal(agent.nodeId, [agent.h3Index]);
    return fog;
  }

  reveal(nodeId: string, cells: Iterable<string>): void {
    const known = this.byNode.get(nodeId) ?? new Set<string>();
    for (const h3 of cells) known.add(h3);
    this.byNode.set(nodeId, known);
  }

  knownTo(nodeId: string): ReadonlySet<string> {
    return this.byNode.get(nodeId) ?? new Set<string>();
  }

  union(): Set<string> {
    return new Set([...this.byNode.values()].flatMap((set) => [...set]));
  }

  toRecord(): Record<string, string[]> {
    return Object.fromEntries([...this.byNode].map(([nodeId, set]) => [nodeId, [...set]]));
  }
}
