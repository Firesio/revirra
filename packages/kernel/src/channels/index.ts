import {
  handleBiomassGrowth,
  handleEmission,
  handleSoilRemediation,
} from "./biosphere-channels";
import {
  handlePowerProducer,
  handlePowerStorage,
  handleWaterCondenser,
} from "./power-channels";
import { handleAirFilter } from "./air-filter-channel";
import { handleAutoDigger, handleWorkshop } from "./machine-channels";
import { ChannelRegistry } from "./registry";
import {
  handleDepotStorage,
  handleRfRelay,
  handleSensorPrecursor,
  handleShelterRetrofitBay,
} from "./utility-channels";

export * from "./registry";
export { drawHexMaterial } from "./power-channels";

export function createDefaultChannelRegistry(): ChannelRegistry {
  return new ChannelRegistry({
    PowerProducer: handlePowerProducer,
    PowerStorage: handlePowerStorage,
    Emission: handleEmission,
    SoilRemediation: handleSoilRemediation,
    BiomassGrowth: handleBiomassGrowth,
    DepotStorage: handleDepotStorage,
    ShelterRetrofitBay: handleShelterRetrofitBay,
    RfRelay: handleRfRelay,
    SensorPrecursor: handleSensorPrecursor,
    WaterCondenser: handleWaterCondenser,
    AirFilter: handleAirFilter,
    AutoDigger: handleAutoDigger,
    Workshop: handleWorkshop,
  });
}
