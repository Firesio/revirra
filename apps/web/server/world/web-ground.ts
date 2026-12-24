/**
 * Public view of charted ground. Shape, coast and height of the land come from the terrain
 * tiles, which the map reads by itself; this adds what the surveys found and what changed.
 */

import { poiKindName, structureTemplateName, type DepositView, type GroundView, type PlateView, type StructureView } from "@revirra/contract";
import * as z from "zod/mini";
import { CATALOGUE } from "@revirra/catalogue";
import { busHoldsKwh, busOutputKw, cellsOnBus, plateCell, windAt, type HexCell, type PlaceMark, type InscribedPlate, type StructureInstance, type WorldState } from "@revirra/kernel";
import { nodeColors } from "./node-colors.ts";
import { publicText } from "./public-text.ts";
import { epochLabel, traceSentence } from "./viewer-text.ts";
import { tenths } from "./web-structure.ts";

const MAX_PUBLIC_PLATES = 12;
const MAX_DEPOSIT_TAGS = 3;
const MAX_PUBLIC_MARKS = 6;
const MAX_PUBLIC_TRACES = 6;

export function projectPlates(state: WorldState, plates: readonly InscribedPlate[]): PlateView[] {
  return plates.slice(-MAX_PUBLIC_PLATES).map((p) => ({
    id: p.plateId, text: publicText(p.text), maker: p.makerCallsign, generation: p.generation,
    conditionPct: Math.round(p.integrityPct), madeAt: epochLabel(p.createdAtEpochMin),
    ...(p.holder.kind === "structure" ? { structureId: p.holder.structureId } : {}),
    ...(p.parentPlateId ? { copyOfMaker: state.plates[p.parentPlateId]?.makerCallsign ?? "a lost plate" } : {}),
  }));
}

/** Smoke goes where the wind goes, for as long as something burns. */
function smokeOf(state: WorldState, s: StructureInstance): Pick<StructureView, "smokeDeg"> {
  const cell = state.cells[s.h3Index];
  const isBurning = s.template === "slag_burner" && s.status === "OPERATIONAL" && (s.outputKw ?? 0) > 0;
  return cell && isBurning ? { smokeDeg: Math.round(windAt(state, cell).towardDeg / 10) * 10 } : {};
}

/** Current on the bus of a cell: from a source, on the wires or in a bank. */
function hasCurrent(state: WorldState, h3: string): boolean {
  const cells = cellsOnBus(state, h3, CATALOGUE);
  return (busOutputKw(state, h3, CATALOGUE) ?? 0) > 0 || busHoldsKwh(state, cells) > 0.01 || Object.values(state.structures).some((s) => s.storedKwh > 0.01 && cells.includes(s.h3Index));
}

/** A sound structure that stands still: a source that gives nothing, or a machine without current. */
function isIdle(state: WorldState, s: StructureInstance): boolean {
  if (s.status !== "OPERATIONAL") return false;
  if (s.outputKw !== undefined) return s.outputKw <= 0;
  if (s.isOnAir !== undefined) return !s.isOnAir;
  if (s.fieldStrength !== undefined) return s.fieldStrength <= 0;
  const needsPower = CATALOGUE.designs[s.template]?.channels.some((c) => "powerKw" in c && c.powerKw > 0) ?? false;
  return needsPower && !hasCurrent(state, s.h3Index);
}

/** What the building itself shows on the map: the lamps of a bank, the glow of a tower. */
function levelOf(s: StructureInstance): Pick<StructureView, "levelPct"> {
  if (s.status !== "OPERATIONAL") return {};
  if (s.fieldStrength !== undefined) return { levelPct: Math.round(s.fieldStrength * 10) * 10 };
  const bank = CATALOGUE.designs[s.template]?.channels.find((c) => c.type === "PowerStorage");
  return bank?.type === "PowerStorage" ? { levelPct: tenths(s.storedKwh, bank.capacityKwh) * 100 } : {};
}

/** The ground remembers who finished what, and when. */
function builtAt(state: WorldState, s: StructureInstance): Pick<StructureView, "builtAtMin"> {
  const trace = state.cells[s.h3Index]?.traces?.findLast((t) => t.act === `built ${s.template} ${s.structureId}`);
  return trace ? { builtAtMin: trace.epochMin } : {};
}

function projectStructure(state: WorldState, s: StructureInstance, colorOf: (nodeId: string) => string): StructureView {
  const progressPct = s.status === "OPERATIONAL" ? 100 : Math.min(99, Math.round((s.buildProgressMin / Math.max(1, s.buildTotalMin)) * 100));
  return {
    id: s.structureId, template: z.parse(structureTemplateName, s.template), ownerUnitId: s.ownerAgentId, ownerNodeId: s.ownerNodeId, status: s.status, tier: s.tier,
    progressPct, integrityPct: Math.round(s.integrityPct), allowedNodes: [...s.allowedNodes], ...(s.locked ? { isLocked: true } : {}),
    color: colorOf(s.ownerNodeId), ...builtAt(state, s), ...(isIdle(state, s) ? { isIdle: true } : {}),
    ...(s.gridTag ? { gridTag: publicText(s.gridTag) } : {}), ...smokeOf(state, s), ...levelOf(s),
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
  const { type, intactCryoCore, bioSamplesRemaining, seedKind, recordedPlace } = c.poi;
  return { poi: { kind: z.parse(poiKindName, type), ...(intactCryoCore === undefined ? {} : { intactCryoCore }), ...(bioSamplesRemaining === undefined ? {} : { bioSamplesRemaining }), ...(seedKind ? { seedKind } : {}), ...(recordedPlace ? { leadsTo: z.parse(poiKindName, recordedPlace.kind) } : {}) } };
}

/** What happened here, newest first. */
function projectTraces(c: HexCell): Pick<GroundView, "traces"> {
  if (!c.traces?.length) return {};
  return { traces: c.traces.slice(-MAX_PUBLIC_TRACES).reverse().map((t) => ({ who: publicText(t.byCallsign), act: traceSentence(t.act), at: epochLabel(t.epochMin) })) };
}

/** About what one building takes: less than this is not worth a trip. Rock and water lie everywhere and are left out. */
const WORTH_KG = { scrap_steel: 90, copper: 20, silicon_waste: 25, carbon_slag: 150, neutralizer_chem: 60 } as const;
const PLENTY = 5;

/** Levels and not kilograms, since agents may read the public view too (O-10). */
function projectDeposits(c: HexCell, colorOf: (nodeId: string) => string): Pick<GroundView, "deposits"> {
  const deposits = Object.entries(WORTH_KG).flatMap(([material, worth]): DepositView[] => {
    const kg = Object.entries(c.resources).find(([id]) => id === material)?.[1] ?? 0;
    const digger = c.traces?.findLast((t) => t.act.endsWith(`dug ${material}`));
    if (kg < worth && (!digger || kg < 1)) return [];
    const level = kg >= worth * PLENTY ? "plenty" : kg >= worth ? "some" : "nearly_gone";
    return [{ material, level, ...(digger ? { diggerColor: colorOf(digger.byNodeId) } : {}) }];
  });
  return deposits.length > 0 ? { deposits } : {};
}

function projectMarks(marks: readonly PlaceMark[], colorOf: (nodeId: string) => string): Pick<GroundView, "marks"> {
  if (marks.length === 0) return {};
  const newest = [...marks].sort((a, b) => b.epochMin - a.epochMin).slice(0, MAX_PUBLIC_MARKS);
  return { marks: newest.map((m) => ({ id: m.markId, who: publicText(m.byCallsign), color: colorOf(m.byNodeId), text: publicText(m.text), at: epochLabel(m.epochMin), epochMin: m.epochMin, isInternal: m.isInternal })) };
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
  const structures = groupByCell(Object.values(state.structures), (s) => s.h3Index);
  const plates = groupByCell(Object.values(state.plates), (p) => (p.holder.kind === "unit" ? undefined : plateCell(state, p)));
  const marks = groupByCell(Object.values(state.marks), (m) => m.h3Index);
  const colorOf = nodeColors(state);
  return cells.map((c) => {
    const here = plates.get(c.h3Index) ?? [];
    return {
      h3Index: c.h3Index, lat: Number(c.lat.toFixed(4)), lon: Number(c.lon.toFixed(4)), biome: c.biome,
      soilHealth: Number(c.revivalMetrics.soilHealth.toFixed(2)),
      biomass: Number(c.revivalMetrics.biomass.toFixed(2)),
      airPurity: Number(c.revivalMetrics.airPurity.toFixed(2)),
      ...(c.isGreenHex ? { living: true } : {}), ...(c.flora ? { flora: [...c.flora] } : {}),
      structures: (structures.get(c.h3Index) ?? []).map((s) => projectStructure(state, s, colorOf)),
      ...projectMaterials(c), ...projectDeposits(c, colorOf), ...projectMarks(marks.get(c.h3Index) ?? [], colorOf), ...projectPoi(c), ...projectTraces(c),
      ...(here.length > 0 ? { plates: projectPlates(state, here) } : {}),
    };
  });
}
