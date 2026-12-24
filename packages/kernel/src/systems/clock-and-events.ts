import { computeChassisStats } from "../helpers/chassis-math";
import { haversineKm } from "../helpers/hex-math";
import {
  addMaterial,
  allocateId,
  emitEvent,
  isInsideArea,
  isNodeAuthorizedForStructure,
  markDirtyAgent,
  markDirtyCell,
} from "../helpers/state-utils";
import { pushUnitEvent } from "../helpers/unit-buffers";
import type {
  ActiveWorldEvent,
  AgentUnit,
  CatalogueData,
  DomainEvent,
  StructureInstance,
  WeatherEventKind,
  WorldState,
} from "../types/index";

const FRONT_ADVICE: Readonly<Record<WeatherEventKind, string>> = {
  acid_dust_front: "acid dust front: hull corrosion, solar yield near zero, radio range cut",
  acid_monsoon: "acid monsoon: fordable crossings flood, tailings wash downhill",
  thermal_inversion: "thermal inversion: exhaust stops dispersing downwind and settles on every side",
  acid_fog: "acid fog: hulls and open goods are eaten, wind and sun power stop",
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

  for (const front of state.activeEvents) {
    advanceFront(state, front, catalogue, events);
  }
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
      ...(front.targetH3 === undefined ? { area: front.area } : {}),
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
    const here = state.cells[unit.h3Index];
    if (
      !here ||
      !isInsideArea(front.area, here) ||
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

/** Neighbouring cells lie about this far apart. */
const CELL_SPACING_KM = 2.4;

/** A mast warns the chassis around it, not its node's chassis on the other side of the Earth. */
function isInMastRange(state: WorldState, unit: AgentUnit, mast: StructureInstance, rings: number): boolean {
  const here = state.cells[unit.h3Index];
  const there = state.cells[mast.h3Index];
  return here !== undefined && there !== undefined && haversineKm(here.lat, here.lon, there.lat, there.lon) <= (rings + 0.5) * CELL_SPACING_KM;
}

/** How far ahead the instruments of a chassis, or of a mast it may use nearby, read the weather; 0 without any. */
export function precursorLeadHours(state: WorldState, unit: AgentUnit, catalogue: CatalogueData): number {
  let lead = computeChassisStats(unit, catalogue).precursorLeadHours;
  for (const s of Object.values(state.structures)) {
    if (s.status !== "OPERATIONAL" || !isNodeAuthorizedForStructure(unit, s)) {
      continue;
    }
    for (const ch of catalogue.designs[s.template]?.channels ?? []) {
      if (ch.type === "SensorPrecursor" && isInMastRange(state, unit, s, ch.scanRadiusHexes)) {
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
  emitEvent(state, events, {
    type: "WEATHER_STARTED",
    area: front.area,
    summary: `Weather front overhead — ${FRONT_ADVICE[front.kind]}`,
    data: { kind: front.kind },
  });
}

function handleOrbitalDebrisImpact(
  state: WorldState,
  front: ActiveWorldEvent,
  events: DomainEvent[],
): void {
  const cell = front.targetH3 ? state.cells[front.targetH3] : undefined;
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
    area: front.area,
    summary: `Orbital debris impacted h3:${cell.h3Index} — crater holds alloy scrap and precision_parts`,
  });
}

function exposeSubsurfaceCache(
  state: WorldState,
  front: ActiveWorldEvent,
  events: DomainEvent[],
): void {
  const cell = front.targetH3 ? state.cells[front.targetH3] : undefined;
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
    area: front.area,
    summary: `Seismic trace: ground collapsed at h3:${cell.h3Index}, a buried technical cache lies open`,
  });
}
