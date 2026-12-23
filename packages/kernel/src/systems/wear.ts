/**
 * Everything made fades. The world does not ask whose it is or how long its maker has been
 * away: what stands is what somebody kept working on.
 */

import { bringDown } from "../helpers/structure-end";
import { addMaterial, clamp, emitEvent, hasActiveWeather, markDirtyAgent, markDirtyCell, markDirtyStructure, mergeMaterialRecords } from "../helpers/state-utils";
import { formatLoad } from "../helpers/cargo-rack";
import { crossedInterval } from "../helpers/world-interval";
import type { CatalogueData, DomainEvent, H3Index, StructureInstance, WorldState } from "../types/index";

const WEAR_INTERVAL_MIN = 60;
/** Its node hears once that a structure is going, while there is still time. */
const WARN_BELOW_PCT = 65;
const OUT_OF_SERVICE_BELOW_PCT = 50;

export function runWearSystem(state: WorldState, stepMin: number, catalogue: CatalogueData, events: DomainEvent[]): void {
  if (!crossedInterval(state, stepMin, WEAR_INTERVAL_MIN)) return;
  for (const s of Object.values(state.structures)) wearStructure(state, s, catalogue, events);
  wearHulls(state, catalogue);
  crumbleWrecks(state, catalogue);
  fadeTraces(state, catalogue);
}

function exposure(state: WorldState, h3Index: H3Index, { wear }: CatalogueData): number {
  const cell = state.cells[h3Index];
  const storm = hasActiveWeather(state, "acid_dust_front", cell) || hasActiveWeather(state, "acid_monsoon", cell);
  return (storm ? wear.stormFactor : 1) * (cell?.isGreenHex ? wear.livingGroundFactor : 1);
}

function wearStructure(state: WorldState, s: StructureInstance, catalogue: CatalogueData, events: DomainEvent[]): void {
  const before = s.integrityPct;
  s.integrityPct = Number(Math.max(0, before - catalogue.wear.structurePctPerHour * exposure(state, s.h3Index, catalogue)).toFixed(3));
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
