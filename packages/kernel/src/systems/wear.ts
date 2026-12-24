/**
 * Everything made fades. The world does not ask whose it is or how long its maker has been
 * away: what stands is what somebody kept working on.
 */

import { bringDown } from "../helpers/structure-end";
import { dustLeftAt } from "../helpers/air-filter";
import { fogAcidAt } from "../helpers/acid-fog";
import { lastToSetDown } from "../helpers/traces";
import { ALL_MATERIALS } from "../types/index";
import { addMaterial, clamp, emitEvent, getMaterialQty, hasActiveWeather, markDirtyAgent, markDirtyCell, markDirtyStructure, mergeMaterialRecords, removeMaterial } from "../helpers/state-utils";
import { formatLoad } from "../helpers/cargo-rack";
import { cutCover, hoodedCover } from "../helpers/living-cover";
import { fadeMarks } from "../helpers/place-marks";
import { leakCarriedCharge } from "../helpers/electrolyte";
import { crossedInterval } from "../helpers/world-interval";
import type { CatalogueData, DomainEvent, H3Index, MaterialRecord, StructureInstance, WorldState } from "../types/index";

const WEAR_INTERVAL_MIN = 60;
/** Its node hears once that a structure is going, while there is still time. */
const WARN_BELOW_PCT = 65;
const OUT_OF_SERVICE_BELOW_PCT = 50;

export function runWearSystem(state: WorldState, stepMin: number, catalogue: CatalogueData, events: DomainEvent[]): void {
  if (!crossedInterval(state, stepMin, WEAR_INTERVAL_MIN)) return;
  for (const s of Object.values(state.structures)) wearStructure(state, s, catalogue, events);
  eatOpenGoods(state, catalogue, events);
  leakCarriedCharge(state, WEAR_INTERVAL_MIN / 60, catalogue);
  burnCover(state, catalogue);
  wearHulls(state, catalogue);
  crumbleWrecks(state, catalogue);
  fadeTraces(state, catalogue);
  fadeMarks(state, state.clock.epochMin - catalogue.wear.traceLastsHours * 60);
}

function exposure(state: WorldState, h3Index: H3Index, { wear }: CatalogueData): number {
  const cell = state.cells[h3Index];
  const storm = hasActiveWeather(state, "acid_dust_front", cell) || hasActiveWeather(state, "acid_monsoon", cell);
  return (storm ? 1 + (wear.stormFactor - 1) * dustLeftAt(cell) : 1) * (cell?.isGreenHex ? wear.livingGroundFactor : 1);
}

function structureWearPct(state: WorldState, s: StructureInstance, catalogue: CatalogueData): number {
  const cell = state.cells[s.h3Index];
  const inFog = catalogue.fog.structurePctPerHour * fogAcidAt(state, cell, catalogue);
  return catalogue.wear.structurePctPerHour * (catalogue.designs[s.template]?.wearMult ?? 1) * exposure(state, s.h3Index, catalogue) + inFog;
}

/** Worth telling whoever left them there. */
const TELL_FROM_KG = 10;

/** Fog eats what lies in the open; under a roof it is safe. */
function eatOpenGoods(state: WorldState, catalogue: CatalogueData, events: DomainEvent[]): void {
  for (const cell of Object.values(state.cells)) {
    const acid = Object.keys(cell.groundItems).length === 0 ? 0 : fogAcidAt(state, cell, catalogue);
    if (acid <= 0) continue;
    const eaten: MaterialRecord = {};
    for (const material of ALL_MATERIALS) {
      if (!catalogue.materials[material].isEatenByAcid) continue;
      const lost = getMaterialQty(cell.groundItems, material) * catalogue.fog.openGoodsLossPerHour * acid;
      addMaterial(eaten, material, removeMaterial(cell.groundItems, material, lost));
    }
    const goods = Object.keys(eaten);
    if (goods.length === 0) continue;
    markDirtyCell(state, cell.h3Index);
    if (Object.values(eaten).reduce((sum, kg) => sum + kg, 0) < TELL_FROM_KG) continue;
    const owner = lastToSetDown(cell, goods)?.byNodeId;
    emitEvent(state, events, {
      type: "GOODS_EATEN",
      ...(owner ? { targetNodeId: owner } : {}),
      h3Index: cell.h3Index,
      summary: `Acid fog ate ${formatLoad(eaten)} lying in the open at h3:${cell.h3Index}; ${formatLoad(cell.groundItems)} left there`,
    });
  }
}

/** The first rows take the worst of it. What one kind cannot bear another can, so mixed cover loses less. */
function burnCover(state: WorldState, catalogue: CatalogueData): void {
  const burnt = Object.values(state.cells).flatMap((cell) => {
    const acid = cell.revivalMetrics.biomass > 0 ? fogAcidAt(state, cell, catalogue) : 0;
    return acid > 0 ? [{ cell, loss: (catalogue.fog.coverLossPerHour * acid) / Math.max(1, cell.flora?.length ?? 1) }] : [];
  });
  for (const { cell, loss } of burnt) {
    cutCover(cell, loss, hoodedCover(state, cell.h3Index, catalogue));
    markDirtyCell(state, cell.h3Index);
  }
}

function wearStructure(state: WorldState, s: StructureInstance, catalogue: CatalogueData, events: DomainEvent[]): void {
  const before = s.integrityPct;
  s.integrityPct = Number(Math.max(0, before - structureWearPct(state, s, catalogue)).toFixed(3));
  markDirtyStructure(state, s.structureId);
  const at = `${s.template} ${s.structureId} at h3:${s.h3Index}`;
  const tell = (type: string, summary: string): void => {
    emitEvent(state, events, { type, targetNodeId: s.ownerNodeId, structureId: s.structureId, h3Index: s.h3Index, summary });
  };
  if (s.integrityPct <= 0) {
    const left = formatLoad(bringDown(state, s, catalogue, events));
    tell("STRUCTURE_COLLAPSED", `${at} rusted through and fell in; on the ground there: ${left || "nothing"}`);
    return;
  }
  const passed = (limit: number): boolean => before >= limit && s.integrityPct < limit;
  if (passed(OUT_OF_SERVICE_BELOW_PCT) && s.status === "OPERATIONAL") {
    s.status = "FAULTED";
    tell("STRUCTURE_FAULTED", `${at} is worn to ${s.integrityPct.toFixed(0)}% and out of service until somebody repairs it`);
  } else if (passed(WARN_BELOW_PCT)) {
    tell("STRUCTURE_WORN", `${at} is worn to ${s.integrityPct.toFixed(0)}%, it stops working below ${String(OUT_OF_SERVICE_BELOW_PCT)}%`);
  }
}

function wearHulls(state: WorldState, catalogue: CatalogueData): void {
  const { hullPctPerHour, sealedHullFactor } = catalogue.wear;
  for (const unit of Object.values(state.agents)) {
    if (unit.lifecycleState === "DESTROYED" || unit.transit) continue;
    const isSealed = unit.lifecycleState === "SEALED_STANDBY" || unit.standbyMode === "sealed";
    unit.chassis.hullPct = clamp(unit.chassis.hullPct - hullPctPerHour * (isSealed ? sealedHullFactor : 1), 0, 100);
    markDirtyAgent(state, unit.agentId);
  }
}

/** What an old wreck still held comes loose; its modules are eaten through. */
function crumbleWrecks(state: WorldState, catalogue: CatalogueData): void {
  for (const wreck of Object.values(state.wrecks)) {
    const cell = state.cells[wreck.h3Index];
    if (!cell || state.clock.epochMin - wreck.createdAtEpochMin < catalogue.wear.wreckLastsHours * 60) continue;
    addMaterial(cell.groundItems, "scrap_steel", wreck.recoverableScrapSteel);
    mergeMaterialRecords(cell.groundItems, wreck.inventory);
    markDirtyCell(state, cell.h3Index);
    delete state.wrecks[wreck.wreckId];
  }
}

function fadeTraces(state: WorldState, catalogue: CatalogueData): void {
  const oldest = state.clock.epochMin - catalogue.wear.traceLastsHours * 60;
  for (const cell of Object.values(state.cells)) {
    if (!cell.traces?.some((t) => t.epochMin < oldest)) continue;
    cell.traces = cell.traces.filter((t) => t.epochMin >= oldest);
    markDirtyCell(state, cell.h3Index);
  }
}
