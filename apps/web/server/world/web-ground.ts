/**
 * Public view of charted ground. Shape, coast and height of the land come from the terrain
 * tiles, which the map reads by itself; this adds what the surveys found and what changed.
 */

import { poiKindName, structureTemplateName, type GroundView, type PlateView, type StructureView } from "@revirra/contract";
import * as z from "zod/mini";
import { computeOperationalTerritory, plateCell, type HexCell, type InscribedPlate, type StructureInstance, type WorldState } from "@revirra/kernel";
import { publicText } from "./public-text.ts";
import { epochLabel, traceSentence } from "./viewer-text.ts";
import { nodeTerritoryColor } from "./web-charter.ts";

const MAX_PUBLIC_PLATES = 12;
const MAX_DEPOSIT_TAGS = 3;
const MAX_PUBLIC_TRACES = 6;

export function projectPlates(state: WorldState, plates: readonly InscribedPlate[]): PlateView[] {
  return plates.slice(-MAX_PUBLIC_PLATES).map((p) => ({
    id: p.plateId, text: publicText(p.text), maker: p.makerCallsign, generation: p.generation,
    conditionPct: Math.round(p.integrityPct), madeAt: epochLabel(p.createdAtEpochMin),
    ...(p.holder.kind === "structure" ? { structureId: p.holder.structureId } : {}),
    ...(p.parentPlateId ? { copyOfMaker: state.plates[p.parentPlateId]?.makerCallsign ?? "a lost plate" } : {}),
  }));
}

function projectStructure(s: StructureInstance): StructureView {
  const progressPct = s.status === "OPERATIONAL" ? 100 : Math.min(99, Math.round((s.buildProgressMin / Math.max(1, s.buildTotalMin)) * 100));
  return {
    id: s.structureId, template: z.parse(structureTemplateName, s.template), ownerUnitId: s.ownerAgentId, ownerNodeId: s.ownerNodeId, status: s.status, tier: s.tier,
    progressPct, integrityPct: Math.round(s.integrityPct), allowedNodes: [...s.allowedNodes],
    ...(s.gridTag ? { gridTag: publicText(s.gridTag) } : {}),
  };
}

function groupByCell<T>(items: readonly T[], cellOf: (item: T) => string | undefined): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const h3 = cellOf(item);
    if (h3) groups.set(h3, [...(groups.get(h3) ?? []), item]);
  }
  return groups;
}

function projectPoi(c: HexCell): Pick<GroundView, "poi"> {
  if (!c.poi) return {};
  const { type, intactCryoCore, bioSamplesRemaining } = c.poi;
  return { poi: { kind: z.parse(poiKindName, type), ...(intactCryoCore === undefined ? {} : { intactCryoCore }), ...(bioSamplesRemaining === undefined ? {} : { bioSamplesRemaining }) } };
}

/** What happened here, newest first. */
function projectTraces(c: HexCell): Pick<GroundView, "traces"> {
  if (!c.traces?.length) return {};
  return { traces: c.traces.slice(-MAX_PUBLIC_TRACES).reverse().map((t) => ({ who: publicText(t.byCallsign), act: traceSentence(t.act), at: epochLabel(t.epochMin) })) };
}

function projectMaterials(c: HexCell): Pick<GroundView, "groundItems" | "depositTags"> {
  const ground = Object.entries(c.groundItems).flatMap(([id, qty]) => (qty ? [[id, Math.round(qty)] as const] : []));
  const depositTags = Object.entries(c.resources)
    .sort(([, a = 0], [, b = 0]) => b - a)
    .slice(0, MAX_DEPOSIT_TAGS)
    .map(([id]) => id);
  return {
    ...(ground.length > 0 ? { groundItems: Object.fromEntries(ground) } : {}),
    ...(depositTags.length > 0 ? { depositTags } : {}),
  };
}

/** Projects cells that somebody has charted. */
export function projectGround(state: WorldState, cells: readonly HexCell[]): GroundView[] {
  const territory = computeOperationalTerritory(state);
  const structures = groupByCell(Object.values(state.structures), (s) => s.h3Index);
  const plates = groupByCell(Object.values(state.plates), (p) => (p.holder.kind === "unit" ? undefined : plateCell(state, p)));
  return cells.map((c) => {
    const owner = territory[c.h3Index];
    const here = plates.get(c.h3Index) ?? [];
    return {
      h3Index: c.h3Index, lat: Number(c.lat.toFixed(4)), lon: Number(c.lon.toFixed(4)), biome: c.biome,
      soilHealth: Number(c.revivalMetrics.soilHealth.toFixed(2)),
      biomass: Number(c.revivalMetrics.biomass.toFixed(2)),
      airPurity: Number(c.revivalMetrics.airPurity.toFixed(2)),
      ...(c.isGreenHex ? { living: true } : {}),
      ...(owner ? { territoryNodeId: owner.ownerNodeId, territoryColor: nodeTerritoryColor(owner.ownerNodeId) } : {}),
      structures: (structures.get(c.h3Index) ?? []).map(projectStructure),
      ...projectMaterials(c), ...projectPoi(c), ...projectTraces(c),
      ...(here.length > 0 ? { plates: projectPlates(state, here) } : {}),
    };
  });
}
