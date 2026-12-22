/** Localhost director: builds a weather or debris event for the kernel's event queue. */

import type { DevEvent } from "@revirra/contract";
import type { ActiveWorldEvent, WorldState } from "@revirra/kernel";

const DEFAULT_DURATION_MIN = { acid_dust_front: 720, acid_monsoon: 360, orbital_debris_reentry: 60 } as const;
const PRECURSOR_LEAD_MIN = 120;
const DEFAULT_RADIUS_KM = 150;

export function buildWorldEvent(state: WorldState, event: DevEvent, nowMs: number): ActiveWorldEvent | null {
  const nowEpochMin = state.clock.epochMin;
  const { kind } = event;
  const duration = event.duration_min ?? DEFAULT_DURATION_MIN[kind];
  const over = state.cells[Object.values(state.agents)[0]?.h3Index ?? ""];
  const lat = event.lat ?? over?.lat;
  const lon = event.lon ?? over?.lon;
  if (lat === undefined || lon === undefined) return null;
  const precursor = event.phase === "precursor";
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
    area: { lat, lon, radiusKm: event.radius_km ?? DEFAULT_RADIUS_KM },
  };
}
