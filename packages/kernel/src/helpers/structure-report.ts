/** What a structure is doing, in the words and units of its data plate. */

import { formatAmount } from "./cargo-rack";
import { getMaterialQty } from "./state-utils";
import type { CatalogueData, EffectChannelSpec, HexCell, MaterialId, StructureInstance, WorldState } from "../types/index";

/** Soil reaction shown for a soil condition of 0, and how far it rises towards living ground. */
const PH_AT_ZERO = 2.8;
const PH_SPAN = 4.2;

export function soilPhOf(soilHealth: number): number {
  return PH_AT_ZERO + soilHealth * PH_SPAN;
}

export function describeProcess(state: WorldState, s: StructureInstance, catalogue: CatalogueData): string {
  const cell = state.cells[s.h3Index];
  const design = catalogue.designs[s.template];
  if (!cell || !design || s.status !== "OPERATIONAL") {
    return "";
  }
  return design.channels.map((channel) => describeChannel(state, s, cell, channel)).filter((line) => line.length > 0).join(" · ");
}

function describeChannel(state: WorldState, s: StructureInstance, cell: HexCell, channel: EffectChannelSpec): string {
  switch (channel.type) {
    case "PowerProducer":
      return `${s.outputKw === undefined ? "starting up, first current within minutes" : `delivers ${s.outputKw.toFixed(1)} kW now`}, cell bus holds ${cell.busBufferKwh.toFixed(1)} kWh`;
    case "SoilRemediation": {
      const perHour = (channel.soilGainPerHour * PH_SPAN).toFixed(2);
      const needs = `uses ${String(channel.chemKgPerHour)} kg neutralizer_chem + ${String(channel.waterKgPerHour)} kg fresh_water and ${channel.powerKw.toFixed(1)} kW an hour, soil pH +${perHour} an hour`;
      return `${needs}${missingInputs(state, s, cell, ["neutralizer_chem", "fresh_water"])}`;
    }
    case "BiomassGrowth": {
      const needs = `uses ${String(channel.waterKgPerHour)} kg fresh_water and ${channel.powerKw.toFixed(2)} kW an hour`;
      if (cell.revivalMetrics.soilHealth < channel.minSoilHealth) {
        return `${needs} · STOPPED: nothing grows here before soil pH ${soilPhOf(channel.minSoilHealth).toFixed(1)}, it is about ${soilPhOf(cell.revivalMetrics.soilHealth).toFixed(1)} now`;
      }
      return `${needs}${missingInputs(state, s, cell, s.seedBedSeeded ? ["fresh_water"] : ["bio_sample", "fresh_water"])}`;
    }
    default:
      return "";
  }
}

/** Only what lies in the structure, on the ground or in a store of the same node on the cell can be fed in. */
function missingInputs(state: WorldState, s: StructureInstance, cell: HexCell, materials: readonly MaterialId[]): string {
  const stores = Object.values(state.structures).filter((o) => o.h3Index === s.h3Index && o.status === "OPERATIONAL" && o.ownerNodeId === s.ownerNodeId);
  const count = (m: MaterialId): number => stores.reduce((sum, o) => sum + getMaterialQty(o.storageInventory, m), getMaterialQty(cell.groundItems, m));
  const missing = materials.filter((m) => count(m) < 0.05);
  if (missing.length > 0) {
    return ` · STOPPED: no ${missing.join(" and no ")} within reach, drop or deposit it on this cell`;
  }
  return ` · within reach: ${materials.map((m) => formatAmount(m, count(m))).join(", ")}`;
}
