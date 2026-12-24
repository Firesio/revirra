/** Whose ground is whose, and which masts and filter fields hang together, for the map. The kernel decides both; the page only draws them. */

import type { TerritoryView, WireView } from "@revirra/contract";
import { CATALOGUE } from "@revirra/catalogue";
import { computeOperationalTerritory, fieldLinks, producersOnBus, wiresOf, type StructureInstance } from "@revirra/kernel";
import { cellCentre } from "./earth-grid.ts";
import { nodeColors } from "./node-colors.ts";
import type { ViewerContext } from "./viewer.ts";

/** Under this share of its strength a field is drawn as failing. */
const FULL_FROM = 0.5;

/** Only ground that somebody has charted is shown. */
export function projectTerritories({ state, charted }: ViewerContext): TerritoryView[] {
  const colorOf = nodeColors(state);
  const byNode = new Map<string, { full: string[]; weak: string[] }>();
  for (const [h3, { ownerNodeId, strength }] of Object.entries(computeOperationalTerritory(state, CATALOGUE))) {
    if (!charted.has(h3)) continue;
    const ground = byNode.get(ownerNodeId) ?? { full: [], weak: [] };
    (strength >= FULL_FROM ? ground.full : ground.weak).push(h3);
    byNode.set(ownerNodeId, ground);
  }
  return [...byNode].map(([nodeId, ground]) => ({ nodeId, color: colorOf(nodeId), ...ground }));
}

const mastAt = (s: StructureInstance): WireView["from"] => ({ ...cellCentre(s.h3Index), h3Index: s.h3Index, structureId: s.structureId });

export function projectWires({ state }: ViewerContext): WireView[] {
  const wires = wiresOf(state, CATALOGUE).map(({ from, to }): WireView => ({
    kind: "power", from: mastAt(from), to: mastAt(to), isLive: producersOnBus(state, from.h3Index, CATALOGUE).some((s) => (s.outputKw ?? 0) > 0),
  }));
  return [...wires, ...fieldLinks(state, CATALOGUE).map(({ from, to }): WireView => ({ kind: "field", from: mastAt(from), to: mastAt(to), isLive: true }))];
}
