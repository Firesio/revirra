/** Acid air eats steel. A plate nobody copies again is eventually gone, faster out in the open. */

import { emitEvent, hasActiveWeather } from "../helpers/state-utils";
import { crossedInterval } from "../helpers/world-interval";
import type { DomainEvent, H3Index, PlateHolder, WorldState } from "../types/index";

const WEATHERING_INTERVAL_MIN = 60;
const LOSS_PCT_PER_HOUR: Readonly<Record<PlateHolder["kind"], number>> = {
  ground: 0.5,
  unit: 0.1,
  structure: 0.04,
};
const OPEN_AIR_STORM_MULTIPLIER = 8;

function isStormOver(state: WorldState, h3Index: H3Index): boolean {
  const cell = state.cells[h3Index];
  return hasActiveWeather(state, "acid_dust_front", cell) || hasActiveWeather(state, "acid_monsoon", cell);
}

export function runPlateSystem(state: WorldState, stepMin: number, events: DomainEvent[]): void {
  if (!crossedInterval(state, stepMin, WEATHERING_INTERVAL_MIN)) {
    return;
  }
  for (const plate of Object.values(state.plates)) {
    const exposure = plate.holder.kind === "ground" && isStormOver(state, plate.holder.h3Index) ? OPEN_AIR_STORM_MULTIPLIER : 1;
    plate.integrityPct = Number((plate.integrityPct - LOSS_PCT_PER_HOUR[plate.holder.kind] * exposure).toFixed(2));
    if (plate.integrityPct > 0) {
      continue;
    }
    delete state.plates[plate.plateId];
    if (plate.holder.kind === "unit") {
      emitEvent(state, events, {
        type: "PLATE_LOST",
        agentId: plate.holder.unitId,
        summary: `Plate ${plate.plateId} corroded through and is illegible scrap`,
      });
    }
  }
}
