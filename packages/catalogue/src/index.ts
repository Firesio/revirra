/** The one source of authored world data, validated when it is loaded. */

import greenHexThresholds from "./data/green-hex.json" with { type: "json" };
import loadouts from "./data/loadouts.json" with { type: "json" };
import materials from "./data/materials.json" with { type: "json" };
import retrofits from "./data/retrofits.json" with { type: "json" };
import tools from "./data/skills.json" with { type: "json" };
import wear from "./data/wear.json" with { type: "json" };
import batteryBank from "./data/designs/battery_bank.json" with { type: "json" };
import geothermalTap from "./data/designs/geothermal_tap.json" with { type: "json" };
import landingPad from "./data/designs/landing_pad.json" with { type: "json" };
import radioRelay from "./data/designs/radio_relay.json" with { type: "json" };
import seedBed from "./data/designs/seed_bed.json" with { type: "json" };
import sensorMast from "./data/designs/sensor_mast.json" with { type: "json" };
import shelterRepairBay from "./data/designs/shelter_repair_bay.json" with { type: "json" };
import slagBurner from "./data/designs/slag_burner.json" with { type: "json" };
import soilNeutralizer from "./data/designs/soil_neutralizer.json" with { type: "json" };
import solarPad from "./data/designs/solar_pad.json" with { type: "json" };
import storageDepot from "./data/designs/storage_depot.json" with { type: "json" };
import waterCondenser from "./data/designs/water_condenser.json" with { type: "json" };
import windTurbine from "./data/designs/wind_turbine.json" with { type: "json" };
import { catalogueSchema, toolsSchema } from "./schema.ts";

/** Order is part of the data: agents are told the structures in this order. */
const designs = {
  solar_pad: solarPad,
  slag_burner: slagBurner,
  geothermal_tap: geothermalTap,
  water_condenser: waterCondenser,
  storage_depot: storageDepot,
  landing_pad: landingPad,
  radio_relay: radioRelay,
  soil_neutralizer: soilNeutralizer,
  seed_bed: seedBed,
  shelter_repair_bay: shelterRepairBay,
  wind_turbine: windTurbine,
  battery_bank: batteryBank,
  sensor_mast: sensorMast,
};

export const CATALOGUE = catalogueSchema.parse({ materials, loadouts, retrofits, designs, greenHexThresholds, wear });

export const { skills: SKILLS, presets: TOOL_PRESETS } = toolsSchema.parse(tools);

export { catalogueSchema, toolsSchema };
