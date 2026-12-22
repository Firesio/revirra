/**
 * Draws fronts from the world's own seed, so weather needs no operator and replays identically.
 * Only regions somebody works in get weather; a front covers a circle of ground and quiet
 * spells separate one from the next.
 */

import { allocateId, hasLandingPad, isInsideArea } from "../helpers/state-utils";
import { nextInt } from "../prng";
import type { ActiveWorldEvent, GeoArea, H3Index, HexCell, WeatherEventKind, WorldState } from "../types/index";

const FIRST_FRONT_DELAY_HOURS = { min: 10, max: 18 } as const;
const PRECURSOR_LEAD_MIN = 12 * 60;
const QUIET_HOURS = { min: 20, max: 56 } as const;
/** Below this there is no water for a monsoon to fall from. */
const MONSOON_MIN_WATER = 0.2;

interface FrontSpec {
  readonly kind: WeatherEventKind;
  readonly weight: number;
  readonly hours: readonly [number, number];
  readonly radiusKm: readonly [number, number];
  readonly targeted: boolean;
}

const FRONTS: readonly FrontSpec[] = [
  { kind: "acid_dust_front", weight: 38, hours: [6, 12], radiusKm: [120, 420], targeted: false },
  { kind: "acid_monsoon", weight: 24, hours: [5, 10], radiusKm: [90, 260], targeted: false },
  { kind: "thermal_inversion", weight: 16, hours: [6, 14], radiusKm: [60, 160], targeted: false },
  { kind: "orbital_debris_reentry", weight: 14, hours: [1, 1], radiusKm: [300, 300], targeted: true },
  { kind: "subsurface_collapse", weight: 8, hours: [1, 1], radiusKm: [60, 60], targeted: true },
];

export function runWeatherScheduler(state: WorldState): void {
  const now = state.clock.epochMin;
  state.activeEvents = state.activeEvents.filter((ev) => !ev.endedEmitted);
  const schedule: Record<H3Index, number> = {};
  for (const [region, anchor] of workedRegions(state)) {
    const due = state.nextFrontAtByRegion[region] ?? now + rollHours(state, FIRST_FRONT_DELAY_HOURS);
    schedule[region] = now < due ? due : openFront(state, anchor);
  }
  state.nextFrontAtByRegion = schedule;
}

/** One inhabited cell for each region with a chassis or a structure in it. */
function workedRegions(state: WorldState): Map<H3Index, HexCell> {
  const regions = new Map<H3Index, HexCell>();
  const live = Object.values(state.agents).filter((a) => a.lifecycleState !== "DESTROYED");
  for (const { h3Index } of [...live, ...Object.values(state.structures)]) {
    const cell = state.cells[h3Index];
    if (cell && !regions.has(cell.regionH3)) regions.set(cell.regionH3, cell);
  }
  return regions;
}

/** Returns when this region may draw again. A front already overhead or on its way counts as its weather. */
function openFront(state: WorldState, anchor: HexCell): number {
  const covering = state.activeEvents.find((ev) => ev.targetH3 === undefined && isInsideArea(ev.area, anchor));
  const front = covering ?? drawFront(state, anchor);
  if (!covering) state.activeEvents.push(front);
  return front.endsAtEpochMin + rollHours(state, QUIET_HOURS) - PRECURSOR_LEAD_MIN;
}

function drawFront(state: WorldState, anchor: HexCell): ActiveWorldEvent {
  const spec = pickFrontSpec(state, anchor);
  const startsAt = state.clock.epochMin + PRECURSOR_LEAD_MIN;
  const target = spec.targeted ? pickOpenGround(state, anchor.regionH3) : undefined;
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
    area: target ? { lat: target.lat, lon: target.lon, radiusKm: spec.radiusKm[0] } : placeFront(state, anchor, spec),
    ...(target ? { targetH3: target.h3Index } : {}),
  };
}

/** The eye lands up to half a radius away, so the anchor is always inside and never always at the centre. */
function placeFront(state: WorldState, anchor: HexCell, spec: FrontSpec): GeoArea {
  const radiusKm = roll(state, spec.radiusKm[0], spec.radiusKm[1]);
  const bearing = (roll(state, 0, 359) * Math.PI) / 180;
  const offsetKm = roll(state, 0, Math.floor(radiusKm / 2));
  const lat = Math.max(-89, Math.min(89, anchor.lat + (offsetKm * Math.cos(bearing)) / 111.2));
  const lon = anchor.lon + (offsetKm * Math.sin(bearing)) / (111.2 * Math.max(0.05, Math.cos((anchor.lat * Math.PI) / 180)));
  return { lat, lon: ((lon + 540) % 360) - 180, radiusKm };
}

function pickFrontSpec(state: WorldState, anchor: HexCell): FrontSpec {
  const possible = FRONTS.filter((f) => f.kind !== "acid_monsoon" || anchor.waterAvailability >= MONSOON_MIN_WATER);
  let ticket = roll(state, 1, possible.reduce((sum, f) => sum + f.weight, 0));
  for (const front of possible) {
    ticket -= front.weight;
    if (ticket <= 0) {
      return front;
    }
  }
  return { kind: "acid_dust_front", weight: 1, hours: [6, 12], radiusKm: [120, 420], targeted: false };
}

/** Dry land away from existing sites: an impact must not erase a vault, a recorder or a pad. */
export function pickOpenGround(state: WorldState, regionH3: H3Index): HexCell | undefined {
  const open = Object.values(state.cells).filter(
    (c) => c.regionH3 === regionH3 && !c.isWater && c.poi === null && !hasLandingPad(state, c.h3Index),
  );
  return open.length > 0 ? open[roll(state, 0, open.length - 1)] : undefined;
}

function rollHours(state: WorldState, hours: { readonly min: number; readonly max: number }): number {
  return roll(state, hours.min * 60, hours.max * 60);
}

function roll(state: WorldState, min: number, max: number): number {
  const drawn = nextInt(state.rngState, min, max);
  state.rngState = drawn.nextState;
  return drawn.value;
}
