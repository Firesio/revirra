import { dustLeftAt } from "./air-filter";
import { fogAcidAt } from "./acid-fog";
import { daylightAt } from "./sky";
import { hasActiveWeather } from "./state-utils";
import type { AgentUnit, CatalogueData, WorldState } from "../types/index";

/** What the solar skin of a chassis brings now, wherever it is parked. */
export function computeChassisSolarKw(
  state: WorldState,
  agent: AgentUnit,
  solarPeakW: number,
  catalogue: CatalogueData,
): number {
  const cell = state.cells[agent.h3Index];
  if (!cell) {
    return 0;
  }
  const daylight = daylightAt(state, cell);
  const stormMult = (hasActiveWeather(state, "acid_dust_front", cell) ? 1 - (1 - 0.12) * dustLeftAt(cell) : 1.0) * (1 - fogAcidAt(state, cell, catalogue));
  const cleanAirBonus = cell.revivalMetrics.airPurity >= 0.7 ? 1.25 : 1.0;
  return (solarPeakW / 1000) * cell.sunlightIndex * daylight * stormMult * cleanAirBonus;
}
