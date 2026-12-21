import type { MaterialId } from "./types.js";

export interface StructureBomSpec {
  readonly template: string;
  readonly summary: string;
  readonly bom: Readonly<Partial<Record<MaterialId, number>>>;
  readonly requiresPoi?: "geothermal_vent";
  readonly warning?: string;
}

export const STRUCTURE_ENGINEERING_SPECS: readonly StructureBomSpec[] = [
  {
    template: "solar_pad",
    summary: "Clean daytime 1.8 kW power; output drops 90% in Acid Dust Fronts.",
    bom: { silicon_waste: 40, copper: 15, scrap_steel: 60 },
  },
  {
    template: "slag_burner",
    summary: "Dirty 24/7 storm-proof 3.2 kW power burning carbon_slag.",
    bom: { scrap_steel: 80, copper: 15 },
    warning: "Exhausts acidic soot 3x downwind, degrading air purity and nearby biomass.",
  },
  {
    template: "geothermal_tap",
    summary: "Clean 24/7 4.0 kW power; requires geothermal_vent cell.",
    bom: { scrap_steel: 160, copper: 40, aggregate: 120 },
    requiresPoi: "geothermal_vent",
  },
  {
    template: "water_condenser",
    summary: "Extracts fresh_water continuously when powered.",
    bom: { scrap_steel: 70, copper: 20 },
  },
  {
    template: "storage_depot",
    summary: "Lockable 1200 kg material stockpile overcoming chassis cargo cap.",
    bom: { scrap_steel: 90, aggregate: 80 },
  },
  {
    template: "radio_relay",
    summary: "Extends regional RF horizon to 30 km; configurable repeater/beacon.",
    bom: { scrap_steel: 120, copper: 25, aggregate: 80 },
  },
  {
    template: "soil_neutralizer",
    summary: "Uses neutralizer_chem + fresh_water + power to raise soil pH.",
    bom: { scrap_steel: 80, copper: 15, neutralizer_chem: 30, fresh_water: 20 },
  },
  {
    template: "seed_bed",
    summary: "Requires neutralized soil (pH >= 5.5), bio_sample, fresh_water, and heat.",
    bom: { scrap_steel: 50, fresh_water: 25, bio_sample: 1 },
  },
  {
    template: "shelter_repair_bay",
    summary: "Shields parked chassis from Acid Dust Fronts; supports fast recharge/repair.",
    bom: { scrap_steel: 140, copper: 25, aggregate: 100 },
  },
  {
    template: "wind_turbine",
    summary: "Clean 2.6 kW storm-capable power (requires 2x precision_parts).",
    bom: { precision_parts: 2, scrap_steel: 100, copper: 30, aggregate: 60 },
  },
  {
    template: "battery_bank",
    summary: "Stores 24 kWh clean surplus power for storm survival (requires 2x precision_parts).",
    bom: { precision_parts: 2, copper: 30, scrap_steel: 70 },
  },
  {
    template: "sensor_mast",
    summary: "Wide passive scan, 12h storm precursors, sabotage forensics (1x precision_parts).",
    bom: { precision_parts: 1, silicon_waste: 25, scrap_steel: 60 },
  },
];

export function findStructureSpec(template: string): StructureBomSpec | undefined {
  return STRUCTURE_ENGINEERING_SPECS.find((spec) => spec.template === template);
}
