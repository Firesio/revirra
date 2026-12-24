/** What a structure is doing, in the words and units of its data plate. */

import { describeTower } from "./air-report";
import { formatAmount } from "./cargo-rack";
import { isNeutral } from "../channels/biosphere-channels";
import { digTarget } from "../channels/machine-channels";
import { describeCrowding } from "./crowding";
import { digEffort } from "./deposits";
import { hasTank } from "./electrolyte";
import { describeCover } from "./living-cover";
import { lockerAntenna } from "./offers";
import { busHoldsKwh } from "./cell-bus";
import { cellsOnBus, gridAt } from "./power-grid";
import { relayAntenna } from "./rf-reach";
import { shelterPlaces, unitsInside } from "./shelter";
import { getMaterialQty } from "./state-utils";
import { ALL_MATERIALS } from "../types/index";
import type { BiomassGrowthChannelSpec, CatalogueData, EffectChannelSpec, HexCell, MaterialId, PowerLineChannelSpec, PowerProducerChannelSpec, RfRelayChannelSpec, SoilRemediationChannelSpec, StructureInstance, WorldState } from "../types/index";

/** Soil reaction shown for a soil condition of 0, and how far it rises towards living ground. */
const PH_AT_ZERO = 2.8;
const PH_SPAN = 4.2;

export function soilPhOf(soilHealth: number): number {
  return PH_AT_ZERO + soilHealth * PH_SPAN;
}

/** `slag_burner str_02746 (NODE:trust-tamsin, 4.4 kW)`: what one sees from outside. */
export function nameStructure(s: StructureInstance): string {
  const state = s.status !== "OPERATIONAL" ? `, ${s.status}` : s.outputKw === undefined ? "" : `, ${s.outputKw.toFixed(1)} kW now`;
  return `${s.template} ${s.structureId} (NODE:${s.ownerNodeId}${state})`;
}

export function describeProcess(state: WorldState, s: StructureInstance, catalogue: CatalogueData): string {
  const cell = state.cells[s.h3Index];
  const design = catalogue.designs[s.template];
  if (!cell || !design || s.status !== "OPERATIONAL") {
    return "";
  }
  return [...design.channels.map((channel) => describeChannel(state, s, cell, channel, catalogue)), describeTank(s, catalogue)].filter((line) => line.length > 0).join(" · ");
}

/** The same on every power structure, whatever is in it: what is in it shows only to those it opens to. */
function describeTank(s: StructureInstance, catalogue: CatalogueData): string {
  const { kwhPerKg, fillKw } = catalogue.power.electrolyte;
  return hasTank(s, catalogue) ? `has a tank: current the bus cannot hold turns spent_electrolyte in it into charged_electrolyte, ${String(kwhPerKg)} kWh in a kg, at up to ${String(fillKw)} kW` : "";
}

function describeChannel(state: WorldState, s: StructureInstance, cell: HexCell, channel: EffectChannelSpec, catalogue: CatalogueData): string {
  switch (channel.type) {
    case "PowerProducer":
      return `${s.outputKw === undefined ? "starting up, first current within minutes" : `delivers ${s.outputKw.toFixed(1)} kW now`}, the bus holds ${busHoldsKwh(state, cellsOnBus(state, cell.h3Index, catalogue)).toFixed(1)} kWh${describeFuel(state, s, cell, channel)}${describeCrowding(state, s, channel, catalogue)}`;
    case "SoilRemediation":
      return describeRemediation(state, s, cell, channel);
    case "BiomassGrowth":
      return describeBed(state, s, cell, channel);
    case "ShelterRetrofitBay": {
      const inside = unitsInside(state, s);
      return `${String(inside.length)} of ${String(shelterPlaces(s, catalogue))} places taken${inside.length > 0 ? `: ${inside.map((u) => u.callsign).join(", ")}` : ""}`;
    }
    case "RfRelay":
      return describeRelay(state, s, channel, catalogue);
    case "PowerLine":
      return describeLine(state, s, channel, catalogue);
    case "DepotStorage":
      return `has an escrow locker, its offers are heard ${(lockerAntenna(state, s, catalogue)?.levelKm ?? 0).toFixed(0)} km over flat ground`;
    case "AirFilter":
      return describeTower(state, s, channel, catalogue);
    case "AutoDigger": {
      const material = digTarget(s, cell);
      return material
        ? `digs ${material}, ${(channel.kgPerHour / digEffort(cell, material, catalogue)).toFixed(0)} kg an hour onto the open ground for ${channel.powerKw.toFixed(1)} kW, ${formatAmount(material, getMaterialQty(cell.resources, material))} left in the deposit`
        : `STOPPED: ${s.digs ? `no ${s.digs}` : "no salvage"} left in this ground`;
    }
    case "Workshop": {
      const needs = ALL_MATERIALS.filter((m) => getMaterialQty(channel.takes, m) > 0);
      const takes = needs.map((m) => formatAmount(m, getMaterialQty(channel.takes, m))).join(" + ");
      return `makes one ${channel.makes} from ${takes} in ${String(channel.hoursPerUnit)} h at ${channel.powerKw.toFixed(1)} kW, ${(s.benchHours ?? 0).toFixed(1)} h done${missingInputs(state, s, cell, needs)}`;
    }
    default:
      return "";
  }
}

function describeRemediation(state: WorldState, s: StructureInstance, cell: HexCell, channel: SoilRemediationChannelSpec): string {
  if (isNeutral(cell)) return "rests: the soil here is neutral, it takes nothing until something sours it again";
  const perHour = (channel.soilGainPerHour * PH_SPAN).toFixed(2);
  const needs = `uses ${String(channel.chemKgPerHour)} kg neutralizer_chem + ${String(channel.waterKgPerHour)} kg fresh_water and ${channel.powerKw.toFixed(1)} kW an hour, soil pH +${perHour} an hour`;
  return `${needs}${missingInputs(state, s, cell, ["neutralizer_chem", "fresh_water"])}`;
}

function describeBed(state: WorldState, s: StructureInstance, cell: HexCell, channel: BiomassGrowthChannelSpec): string {
  const needs = `uses ${String(channel.waterKgPerHour)} kg fresh_water and ${channel.powerKw.toFixed(2)} kW an hour`;
  if (cell.revivalMetrics.soilHealth < channel.minSoilHealth) {
    return `${needs} · STOPPED: nothing grows here before soil pH ${soilPhOf(channel.minSoilHealth).toFixed(1)}, it is about ${soilPhOf(cell.revivalMetrics.soilHealth).toFixed(1)} now`;
  }
  return `${needs}${missingInputs(state, s, cell, ["fresh_water"])}${cell.flora ? ` · ${describeCover(cell)}, its hood keeps ${String(Math.round(channel.hoodedCover * 100))}% from acid` : " · STOPPED: no seed yet, any one seed_ capsule from a bio_vault or another bed starts it"}`;
}

function describeRelay(state: WorldState, s: StructureInstance, { rangeKm, upkeepKw, keepsHours }: RfRelayChannelSpec, catalogue: CatalogueData): string {
  if (!s.isOnAir) return `SILENT: it needs ${String(upkeepKw)} kW on this cell`;
  return `on the air for ${s.locked ? "its own node and its allow_nodes" : "every node"}: sends on regional radio it hears, ${(relayAntenna(state, s, catalogue)?.levelKm ?? rangeKm).toFixed(0)} km over flat ground, for ${String(upkeepKw)} kW; keeps public calls ${String(keepsHours)} h for whoever comes into reach, ${String(s.keptCalls?.length ?? 0)} in it now`;
}

function describeLine(state: WorldState, s: StructureInstance, { spanKm }: PowerLineChannelSpec, catalogue: CatalogueData): string {
  const grid = gridAt(state, s.h3Index, catalogue);
  const hangs = grid && grid.masts.length > 1 ? `on one grid with ${grid.masts.filter((m) => m !== s).map((m) => `${m.structureId} at h3:${m.h3Index}`).join(", ")}` : `no other mast open to it within ${String(spanKm)} km`;
  return `feeds this cell and those beside it, ${String(grid?.fedBy.size ?? 0)} cells on this grid, ${hangs}`;
}

/** A furnace without fire says what it waits for: a deposit in the ground does not feed it. */
function describeFuel(state: WorldState, s: StructureInstance, cell: HexCell, spec: PowerProducerChannelSpec): string {
  const fuel = spec.fuelMaterial;
  if (spec.kind !== "fuel_burn" || !fuel) return "";
  if (s.throttlePct === 0) return " · STOPPED: throttle is at 0%";
  if (s.activeBurnFuel === "biomass") return ` · burns the plants of this cell for want of ${fuel}`;
  if (s.activeBurnFuel) return ` · burns up to ${String(spec.fuelKgPerHour ?? 0)} kg ${fuel} an hour${missingInputs(state, s, cell, [fuel])}`;
  const unlit = missingInputs(state, s, cell, [fuel]);
  return `${unlit}${unlit.includes("STOPPED") ? `; ${fuel} still in the ground has to be dug first` : ""}`;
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
