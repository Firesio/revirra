/** Localhost director: builds a weather or debris event for the kernel's event queue. */

import type { ActiveWorldEvent, WorldState } from "@revirra/kernel";
import type { JsonRecord } from "../cf-types.ts";
import { readNumber, readString } from "../util.ts";

const DEFAULT_DURATION_MIN = { acid_dust_front: 720, acid_monsoon: 360, orbital_debris_reentry: 60 } as const;
const PRECURSOR_LEAD_MIN = 120;
const DEFAULT_RADIUS_KM = 150;

export function buildWorldEvent(state: WorldState, event: JsonRecord, nowMs: number): ActiveWorldEvent | null {
  const nowEpochMin = state.clock.epochMin;
  const kind = readString(event, "kind");
  if (kind !== "acid_dust_front" && kind !== "acid_monsoon" && kind !== "orbital_debris_reentry") return null;
  const duration = readNumber(event, "duration_min") ?? DEFAULT_DURATION_MIN[kind];
  const over = state.cells[Object.values(state.agents)[0]?.h3Index ?? ""];
  const lat = readNumber(event, "lat") ?? over?.lat;
  const lon = readNumber(event, "lon") ?? over?.lon;
  if (lat === undefined || lon === undefined) return null;
  const precursor = readString(event, "phase") === "precursor";
  return {
    eventId: `dev_${kind}_${String(nowMs)}`,
    kind,
    precursorAtEpochMin: nowEpochMin - 1,
    startedAtEpochMin: precursor ? nowEpochMin + PRECURSOR_LEAD_MIN : nowEpochMin - 1,
    endsAtEpochMin: nowEpochMin + duration,
    precursorEmitted: false,
    activeEmitted: false,
    endedEmitted: false,
    warnedUnitIds: [],
    area: { lat, lon, radiusKm: readNumber(event, "radius_km") ?? DEFAULT_RADIUS_KM },
  };
}
