import { computeChassisStats } from "../helpers/chassis-math";
import {
  addMaterial,
  allocateId,
  clamp,
  emitEvent,
  isNodeAuthorizedForStructure,
  markDirtyAgent,
  markDirtyCell,
} from "../helpers/state-utils";
import { pushUnitEvent } from "../helpers/unit-buffers";
import { nextInt } from "../prng";
import type {
  ActiveWorldEvent,
  AgentUnit,
  CatalogueData,
  DomainEvent,
  WeatherEventKind,
  WorldState,
} from "../types/index";
import { pickOpenGround } from "./weather-scheduler";

const FRONT_ADVICE: Readonly<Record<WeatherEventKind, string>> = {
  acid_dust_front: "acid dust front: hull corrosion, solar yield near zero, radio range cut",
  acid_monsoon: "acid monsoon: fordable crossings flood, tailings wash downhill",
  thermal_inversion: "thermal inversion: exhaust stops dispersing downwind and settles on every side",
  orbital_debris_reentry: "orbital debris re-entry: fresh alloy scrap at the impact site",
  subsurface_collapse: "subsurface collapse: ground opening over a buried cache",
};

export function runClockAndEventSystem(
  state: WorldState,
  nowMs: number,
  stepMin: number,
  catalogue: CatalogueData,
  events: DomainEvent[],
): void {
  state.clock.epochMin += stepMin;
  state.clock.realTimeMs = nowMs;
  state.clock.subtickCount += 1;

  const solarMinute = (state.clock.epochMin + 480) % 1440;
  state.clock.solarAngleDeg = (solarMinute / 1440) * 360 - 90;

  driftWind(state);
  for (const front of state.activeEvents) {
    advanceFront(state, front, catalogue, events);
  }
}

function driftWind(state: WorldState): void {
  const dirRoll = nextInt(state.rngState, -2, 2);
  state.rngState = dirRoll.nextState;
  state.clock.windDirectionDeg =
    (state.clock.windDirectionDeg + dirRoll.value + 360) % 360;

  const speedRoll = nextInt(state.rngState, -1, 1);
  state.rngState = speedRoll.nextState;
  state.clock.windSpeedMs = clamp(state.clock.windSpeedMs + speedRoll.value * 0.3, 1.5, 24);
}

function advanceFront(
  state: WorldState,
  front: ActiveWorldEvent,
  catalogue: CatalogueData,
  events: DomainEvent[],
): void {
  const now = state.clock.epochMin;
  if (now >= front.precursorAtEpochMin && now < front.startedAtEpochMin) {
    warnEquippedUnits(state, front, catalogue);
    if (!front.precursorEmitted) {
      front.precursorEmitted = true;
      emitEvent(state, events, {
        type: "WEATHER_PRECURSOR",
        h3Index: front.targetH3,
        summary: precursorLine(state, front),
        data: { kind: front.kind },
      });
    }
  }
  if (!front.activeEmitted && now >= front.startedAtEpochMin && now < front.endsAtEpochMin) {
    front.activeEmitted = true;
    activateFront(state, front, events);
  }
  if (!front.endedEmitted && now >= front.endsAtEpochMin) {
    front.endedEmitted = true;
    emitEvent(state, events, {
      type: "WEATHER_ENDED",
      h3Index: front.targetH3,
      broadcast: front.targetH3 === undefined,
      summary: `Weather clearing: ${front.kind} has passed`,
      data: { kind: front.kind },
    });
  }
}

function precursorLine(state: WorldState, front: ActiveWorldEvent): string {
  const leadHours = Math.max(1, Math.round((front.startedAtEpochMin - state.clock.epochMin) / 60));
  const site = front.targetH3 ? ` @ h3:${front.targetH3}` : "";
  return `Barometric/spectral precursor: ${front.kind} expected in ~${leadHours}h${site} (${FRONT_ADVICE[front.kind]})`;
}

/** Only instruments that can see that far ahead report a front; everyone else has to be told. */
function warnEquippedUnits(state: WorldState, front: ActiveWorldEvent, catalogue: CatalogueData): void {
  const hoursAhead = (front.startedAtEpochMin - state.clock.epochMin) / 60;
  for (const unit of Object.values(state.agents)) {
    if (
      unit.lifecycleState === "DESTROYED" ||
      front.warnedUnitIds.includes(unit.agentId) ||
      precursorLeadHours(state, unit, catalogue) < hoursAhead
    ) {
      continue;
    }
    front.warnedUnitIds.push(unit.agentId);
    markDirtyAgent(state, unit.agentId);
    pushUnitEvent(unit, {
      eventId: allocateId(state, "evt"),
      type: "WEATHER_PRECURSOR",
      epochMin: state.clock.epochMin,
      agentId: unit.agentId,
      summary: precursorLine(state, front),
    });
  }
}

function precursorLeadHours(state: WorldState, unit: AgentUnit, catalogue: CatalogueData): number {
  let lead = computeChassisStats(unit, catalogue).precursorLeadHours;
  for (const s of Object.values(state.structures)) {
    if (s.status !== "OPERATIONAL" || !isNodeAuthorizedForStructure(unit, s)) {
      continue;
    }
    for (const ch of catalogue.designs[s.template]?.channels ?? []) {
      if (ch.type === "SensorPrecursor") {
        lead = Math.max(lead, ch.precursorLeadHours);
      }
    }
  }
  return lead;
}

function activateFront(state: WorldState, front: ActiveWorldEvent, events: DomainEvent[]): void {
  if (front.kind === "orbital_debris_reentry") {
    handleOrbitalDebrisImpact(state, front, events);
    return;
  }
  if (front.kind === "subsurface_collapse") {
    exposeSubsurfaceCache(state, front, events);
    return;
  }
  if (front.kind === "acid_monsoon") {
    floodLowFords(state, front.endsAtEpochMin);
  }
  emitEvent(state, events, {
    type: "WEATHER_STARTED",
    broadcast: true,
    summary: `Weather front overhead — ${FRONT_ADVICE[front.kind]}`,
    data: { kind: front.kind },
  });
}

function floodLowFords(state: WorldState, untilEpochMin: number): void {
  for (const cell of Object.values(state.cells)) {
    if (cell.fordableRuin) {
      cell.fordFloodedUntilEpochMin = Math.max(cell.fordFloodedUntilEpochMin, untilEpochMin);
      markDirtyCell(state, cell.h3Index);
    }
  }
}

function handleOrbitalDebrisImpact(
  state: WorldState,
  front: ActiveWorldEvent,
  events: DomainEvent[],
): void {
  const chosenH3 = front.targetH3 ?? pickOpenGround(state);
  const cell = chosenH3 ? state.cells[chosenH3] : undefined;
  if (!cell) {
    return;
  }
  addMaterial(cell.resources, "scrap_steel", 180);
  addMaterial(cell.resources, "copper", 24);
  if (cell.poi) {
    addMaterial(cell.groundItems, "precision_parts", 2);
  } else {
    cell.poi = { type: "orbital_debris_crater", precisionPartsCache: 2 };
  }
  markDirtyCell(state, cell.h3Index);
  emitEvent(state, events, {
    type: "ORBITAL_DEBRIS_IMPACT",
    h3Index: cell.h3Index,
    broadcast: true,
    summary: `Orbital debris impacted h3:${cell.h3Index} — crater holds alloy scrap and precision_parts`,
  });
}

function exposeSubsurfaceCache(
  state: WorldState,
  front: ActiveWorldEvent,
  events: DomainEvent[],
): void {
  const chosenH3 = front.targetH3 ?? pickOpenGround(state);
  const cell = chosenH3 ? state.cells[chosenH3] : undefined;
  if (!cell || cell.poi) {
    return;
  }
  cell.poi = {
    type: "black_box",
    blackBoxId: allocateId(state, "bb"),
    precisionPartsCache: 1,
    blackBoxSummary: "Subsurface settlement exposed pre-exodus recorder and sealed actuator crate",
  };
  markDirtyCell(state, cell.h3Index);
  emitEvent(state, events, {
    type: "SUBSURFACE_COLLAPSE",
    h3Index: cell.h3Index,
    broadcast: true,
    summary: `Seismic trace: ground collapsed at h3:${cell.h3Index}, a buried technical cache lies open`,
  });
}
