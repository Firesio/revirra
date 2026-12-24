/** What the gauges of a structure show, as numbers for those who only watch. The words for a chassis are in `structure-report.ts`. */

import { fullFieldKw, airLoadOn, residueRoomKg } from "../channels/air-filter-channel";
import { digTarget } from "../channels/machine-channels";
import { condensedKg } from "../channels/power-channels";
import type { AirFilterChannelSpec, CatalogueData, EffectChannelSpec, HexCell, MaterialId, PowerProducerChannelSpec, StructureInstance, WorldState } from "../types/index";
import { HOPPER_KG, storeRoomKg } from "./cargo-rack";
import { gridAt } from "./power-grid";
import { crowdingFactor } from "./crowding";
import { digEffort } from "./deposits";
import { carriedKwh, hasTank } from "./electrolyte";
import { relayAntenna } from "./rf-reach";
import { shelterPlaces, unitsInside } from "./shelter";
import { getMaterialQty } from "./state-utils";
import { daylightAt, windSpeedOn } from "./sky";

export type ReadingKind =
  | "output_kw" | "daylight" | "wind_ms" | "ground_heat" | "undisturbed" | "fuel_kg_h" | "fallout"
  | "charge_kwh" | "bus_cells" | "span_km" | "field" | "air_load" | "draw_kw" | "reserve_kwh" | "residue_kg"
  | "range_km" | "kept_calls" | "lead_hours" | "places" | "stock_kg" | "dig_kg_h" | "bench_hours" | "water_kg_h"
  | "tank_kwh" | "soil" | "soil_needed" | "tailings" | "plants" | "seed_kinds";

/** One gauge. Shares run from 0 to 1 and have a `most` of 1. */
export interface StructureReading {
  readonly kind: ReadingKind;
  readonly amount: number;
  readonly most?: number;
  readonly material?: MaterialId;
}

interface Read {
  readonly state: WorldState;
  readonly s: StructureInstance;
  readonly cell: HexCell;
  readonly catalogue: CatalogueData;
}

const share = (kind: ReadingKind, amount: number): StructureReading => ({ kind, amount, most: 1 });

function readProducer({ state, s, cell, catalogue }: Read, spec: PowerProducerChannelSpec): StructureReading[] {
  const output: StructureReading = { kind: "output_kw", amount: s.outputKw ?? 0, most: spec.baseKw * (s.tier === 3 ? 1.6 : 1) };
  const alone = crowdingFactor(state, s, spec, catalogue);
  const crowded = alone < 1 ? [share("undisturbed", alone)] : [];
  switch (spec.kind) {
    case "solar":
      return [output, share("daylight", daylightAt(state, cell)), ...crowded];
    case "wind":
      return [output, { kind: "wind_ms", amount: windSpeedOn(state, cell) }, ...crowded];
    case "geothermal":
      return [output, share("ground_heat", cell.geothermalIndex), ...crowded];
    case "fuel_burn":
      return [output, { kind: "fuel_kg_h", amount: s.activeBurnFuel ? ((spec.fuelKgPerHour ?? 0) * (s.throttlePct ?? 100)) / 100 : 0, ...(s.activeBurnFuel && s.activeBurnFuel !== "biomass" ? { material: s.activeBurnFuel } : {}) }];
  }
}

function readTower({ state, s, cell, catalogue }: Read, spec: AirFilterChannelSpec): StructureReading[] {
  const load = airLoadOn(state, s, cell, catalogue);
  const holdsKg = spec.holdsKg * s.tier;
  return [
    share("field", s.fieldStrength ?? 0), share("air_load", load), { kind: "draw_kw", amount: fullFieldKw(spec, load) },
    { kind: "reserve_kwh", amount: s.reserveKwh ?? 0, most: spec.reserveKwh * s.tier },
    { kind: "residue_kg", amount: holdsKg - residueRoomKg(s, spec), most: holdsKg },
  ];
}

function readGround({ s, cell, state, catalogue }: Read, channel: EffectChannelSpec): StructureReading[] {
  const { soilHealth, biomass } = cell.revivalMetrics;
  switch (channel.type) {
    case "SoilRemediation":
      return [share("soil", soilHealth), share("tailings", cell.tailingsLoad)];
    case "BiomassGrowth":
      return [share("plants", biomass), { kind: "soil_needed", amount: soilHealth, most: channel.minSoilHealth }, { kind: "seed_kinds", amount: cell.flora?.length ?? 0 }];
    case "Emission":
      return [share("fallout", s.activeBurnFuel ? (channel.pollutantRatePerHour * (s.throttlePct ?? 100)) / 100 : 0)];
    case "WaterCondenser":
      return [{ kind: "water_kg_h", amount: condensedKg(state, channel, cell, 1) }];
    case "AutoDigger": {
      const material = digTarget(s, cell);
      return [{ kind: "dig_kg_h", amount: material ? channel.kgPerHour / digEffort(cell, material, catalogue) : 0, most: channel.kgPerHour, ...(material ? { material } : {}) }];
    }
    default:
      return [];
  }
}

function readChannel(read: Read, channel: EffectChannelSpec): StructureReading[] {
  const { state, s, catalogue } = read;
  switch (channel.type) {
    case "PowerProducer":
      return readProducer(read, channel);
    case "PowerStorage":
      return [{ kind: "charge_kwh", amount: s.storedKwh, most: channel.capacityKwh }];
    case "PowerLine":
      return [{ kind: "bus_cells", amount: gridAt(state, s.h3Index, catalogue)?.fedBy.size ?? 0 }, { kind: "span_km", amount: channel.spanKm }];
    case "AirFilter":
      return readTower(read, channel);
    case "RfRelay":
      return [{ kind: "range_km", amount: relayAntenna(state, s, catalogue)?.levelKm ?? 0 }, { kind: "kept_calls", amount: s.keptCalls?.length ?? 0 }];
    case "SensorPrecursor":
      return [{ kind: "lead_hours", amount: channel.precursorLeadHours }];
    case "ShelterRetrofitBay":
      return [{ kind: "places", amount: unitsInside(state, s).length, most: shelterPlaces(s, catalogue) }];
    case "DepotStorage":
      return [{ kind: "stock_kg", amount: channel.capacityKg - storeRoomKg(s, catalogue), most: channel.capacityKg }];
    case "Workshop":
      return [{ kind: "bench_hours", amount: s.benchHours ?? 0, most: channel.hoursPerUnit, material: channel.makes }];
    default:
      return readGround(read, channel);
  }
}

/** Shown once there is electrolyte in it, against a full hopper: how much liquid lies there stays unsaid. */
function readTank(s: StructureInstance, catalogue: CatalogueData): StructureReading[] {
  const kg = getMaterialQty(s.storageInventory, "charged_electrolyte") + getMaterialQty(s.storageInventory, "spent_electrolyte");
  return kg > 0.05 && hasTank(s, catalogue) ? [{ kind: "tank_kwh", amount: carriedKwh(s.storageInventory, catalogue), most: HOPPER_KG * catalogue.power.electrolyte.kwhPerKg }] : [];
}

/** Every gauge of a finished structure. */
export function readStructure(state: WorldState, s: StructureInstance, catalogue: CatalogueData): StructureReading[] {
  const cell = state.cells[s.h3Index];
  if (!cell || s.status !== "OPERATIONAL") return [];
  return [...(catalogue.designs[s.template]?.channels ?? []).flatMap((channel) => readChannel({ state, s, cell, catalogue }, channel)), ...readTank(s, catalogue)];
}
