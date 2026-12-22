/**
 * Once a week the Earth Quarantine Authority drops scarce parts on ground where somebody
 * already works and tells every chassis on Earth a day ahead. Whoever is there first takes it.
 */

import { addMaterial, emitEvent, markDirtyCell } from "../helpers/state-utils";
import { nextInt } from "../prng";
import type { DomainEvent, GeoArea, H3Index, WorldState } from "../types/index";
import { pickOpenGround } from "./weather-scheduler";

const DAY_MIN = 24 * 60;
const INTERVAL_MIN = 7 * DAY_MIN;
const NOTICE_MIN = DAY_MIN;
const PRECISION_PARTS = 6;
const NEUTRALIZER_CHEM = 120;
/** Half the circumference of the Earth: everybody hears the notice. */
const WHOLE_EARTH_KM = 20_100;

export function runSupplyDropSystem(state: WorldState, events: DomainEvent[]): void {
  const now = state.clock.epochMin;
  if (state.supplyDrop && now >= state.supplyDrop.landsAtEpochMin) landDrop(state, state.supplyDrop.h3Index, events);
  if (!state.supplyDrop && now >= state.nextSupplyNoticeAtEpochMin) announceDrop(state, events);
}

function announceDrop(state: WorldState, events: DomainEvent[]): void {
  const h3Index = pickDropCell(state);
  const cell = h3Index ? state.cells[h3Index] : undefined;
  if (!cell) return;
  const landsAt = state.clock.epochMin + NOTICE_MIN;
  state.supplyDrop = { h3Index: cell.h3Index, landsAtEpochMin: landsAt };
  state.nextSupplyNoticeAtEpochMin = state.clock.epochMin + INTERVAL_MIN;
  emitEvent(state, events, {
    type: "EQA_SUPPLY_NOTICE",
    h3Index: cell.h3Index,
    area: everywhere(cell.lat, cell.lon),
    summary: `EQA notice to all Trusts: supply pod due in ${String(NOTICE_MIN / 60)} h at h3:${cell.h3Index} (${cell.lat.toFixed(3)}, ${cell.lon.toFixed(3)}): precision_parts ${String(PRECISION_PARTS)}, neutralizer_chem ${String(NEUTRALIZER_CHEM)} kg, free to the first chassis on site`,
  });
}

function landDrop(state: WorldState, h3Index: H3Index, events: DomainEvent[]): void {
  delete state.supplyDrop;
  const cell = state.cells[h3Index];
  if (!cell) return;
  addMaterial(cell.groundItems, "precision_parts", PRECISION_PARTS);
  addMaterial(cell.groundItems, "neutralizer_chem", NEUTRALIZER_CHEM);
  markDirtyCell(state, h3Index);
  emitEvent(state, events, {
    type: "EQA_SUPPLY_LANDED",
    h3Index,
    area: everywhere(cell.lat, cell.lon),
    summary: `EQA supply pod is down at h3:${h3Index}: precision_parts ${String(PRECISION_PARTS)}, neutralizer_chem ${String(NEUTRALIZER_CHEM)} kg on the ground`,
  });
}

function pickDropCell(state: WorldState): H3Index | undefined {
  const regions = new Set(
    Object.values(state.agents)
      .filter((a) => a.lifecycleState !== "DESTROYED" && !a.uplinkLost)
      .flatMap((a) => state.cells[a.h3Index]?.regionH3 ?? []),
  );
  if (regions.size === 0) return undefined;
  const roll = nextInt(state.rngState, 0, regions.size - 1);
  state.rngState = roll.nextState;
  const region = [...regions][roll.value];
  return region ? pickOpenGround(state, region)?.h3Index : undefined;
}

const everywhere = (lat: number, lon: number): GeoArea => ({ lat, lon, radiusKm: WHOLE_EARTH_KM });
