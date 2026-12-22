/** Acid air eats steel. A plate nobody copies again is eventually gone, faster out in the open. */

import { emitEvent, hasActiveWeather } from "../helpers/state-utils";
import { crossedInterval } from "../helpers/world-interval";
import type { DomainEvent, PlateHolder, WorldState } from "../types/index";

const WEATHERING_INTERVAL_MIN = 60;
const LOSS_PCT_PER_HOUR: Readonly<Record<PlateHolder["kind"], number>> = {
  ground: 0.5,
  unit: 0.1,
  structure: 0.04,
};
const OPEN_AIR_STORM_MULTIPLIER = 8;

export function runPlateSystem(state: WorldState, stepMin: number, events: DomainEvent[]): void {
  if (!crossedInterval(state, stepMin, WEATHERING_INTERVAL_MIN)) {
    return;
  }
  const storm = hasActiveWeather(state, "acid_dust_front") || hasActiveWeather(state, "acid_monsoon");
  for (const plate of Object.values(state.plates)) {
    const exposure = storm && plate.holder.kind === "ground" ? OPEN_AIR_STORM_MULTIPLIER : 1;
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
