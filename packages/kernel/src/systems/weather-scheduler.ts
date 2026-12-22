/**
 * Draws the next front from the sector's own seed, so weather needs no operator and replays
 * identically. One front is on the books at a time; quiet spells separate them.
 */

import { allocateId } from "../helpers/state-utils";
import { nextInt } from "../prng";
import type { ActiveWorldEvent, H3Index, WeatherEventKind, WorldState } from "../types/index";

export const FIRST_FRONT_DELAY_MIN = 12 * 60;
const PRECURSOR_LEAD_MIN = 12 * 60;
const QUIET_HOURS = { min: 20, max: 56 } as const;

interface FrontSpec {
  readonly kind: WeatherEventKind;
  readonly weight: number;
  readonly hours: readonly [number, number];
  readonly targeted: boolean;
}

const FRONTS: readonly FrontSpec[] = [
  { kind: "acid_dust_front", weight: 38, hours: [6, 12], targeted: false },
  { kind: "acid_monsoon", weight: 24, hours: [5, 10], targeted: false },
  { kind: "thermal_inversion", weight: 16, hours: [6, 14], targeted: false },
  { kind: "orbital_debris_reentry", weight: 14, hours: [1, 1], targeted: true },
  { kind: "subsurface_collapse", weight: 8, hours: [1, 1], targeted: true },
];

export function runWeatherScheduler(state: WorldState): void {
  const now = state.clock.epochMin;
  state.activeEvents = state.activeEvents.filter((ev) => !ev.endedEmitted);
  if (now < state.nextWeatherAtEpochMin) {
    return;
  }
  const front = drawFront(state);
  state.activeEvents.push(front);
  const quietHours = roll(state, QUIET_HOURS.min, QUIET_HOURS.max);
  state.nextWeatherAtEpochMin = front.endsAtEpochMin + quietHours * 60 - PRECURSOR_LEAD_MIN;
}

function drawFront(state: WorldState): ActiveWorldEvent {
  const spec = pickFrontSpec(state);
  const startsAt = state.clock.epochMin + PRECURSOR_LEAD_MIN;
  const targetH3 = spec.targeted ? pickOpenGround(state) : undefined;
  return {
    eventId: allocateId(state, "wx"),
    kind: spec.kind,
    precursorAtEpochMin: state.clock.epochMin,
    startedAtEpochMin: startsAt,
    endsAtEpochMin: startsAt + roll(state, spec.hours[0], spec.hours[1]) * 60,
    precursorEmitted: false,
    activeEmitted: false,
    endedEmitted: false,
    warnedUnitIds: [],
    ...(targetH3 ? { targetH3 } : {}),
  };
}

function pickFrontSpec(state: WorldState): FrontSpec {
  let ticket = roll(state, 1, FRONTS.reduce((sum, f) => sum + f.weight, 0));
  for (const front of FRONTS) {
    ticket -= front.weight;
    if (ticket <= 0) {
      return front;
    }
  }
  return FRONTS[0] ?? { kind: "acid_dust_front", weight: 1, hours: [6, 12], targeted: false };
}

/** Dry land away from existing sites: an impact must not erase a vault or a recorder. */
export function pickOpenGround(state: WorldState): H3Index | undefined {
  const open = Object.values(state.cells).filter(
    (c) => !c.isWater && c.poi === null && c.h3Index !== state.landingCorridorH3,
  );
  return open.length > 0 ? open[roll(state, 0, open.length - 1)]?.h3Index : undefined;
}

function roll(state: WorldState, min: number, max: number): number {
  const drawn = nextInt(state.rngState, min, max);
  state.rngState = drawn.nextState;
  return drawn.value;
}
