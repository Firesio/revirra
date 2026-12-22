import { computeChassisStats } from "../helpers/chassis-math";
import {
  addMaterial,
  allocateId,
  clamp,
  emitEvent,
  isNodeAuthorizedForStructure,
  markDirtyAgent,
  markDirtyCell,
  pushWakeTrigger,
} from "../helpers/state-utils";
import { nextChance, nextInt } from "../prng";
import type {
  ActiveWorldEvent,
  CatalogueData,
  DomainEvent,
  WorldState,
} from "../types/index";

const SUBTICK_IN_WORLD_MIN = 3;

export function runClockAndEventSystem(
  state: WorldState,
  nowMs: number,
  deltaRealSec: number,
  catalogue: CatalogueData,
  events: DomainEvent[],
): void {
  const stepMin = Math.max(1, Math.round((deltaRealSec / 15) * SUBTICK_IN_WORLD_MIN));
  state.clock.epochMin += stepMin;
  state.clock.realTimeMs = nowMs;
  state.clock.subtickCount += 1;

  const solarMinute = (state.clock.epochMin + 480) % 1440;
  state.clock.solarAngleDeg = (solarMinute / 1440) * 360 - 90;

  driftWind(state);
  processScheduledEvents(state, catalogue, events);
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

function processScheduledEvents(
  state: WorldState,
  catalogue: CatalogueData,
  events: DomainEvent[],
): void {
  const now = state.clock.epochMin;
  for (const ev of state.activeEvents) {
    if (!ev.precursorEmitted && now >= ev.precursorAtEpochMin && now < ev.startedAtEpochMin) {
      ev.precursorEmitted = true;
      emitPrecursorAlerts(state, ev, catalogue, events);
    }
    if (!ev.activeEmitted && now >= ev.startedAtEpochMin && now < ev.endsAtEpochMin) {
      ev.activeEmitted = true;
      activateWorldEvent(state, ev, events);
    }
    if (!ev.endedEmitted && now >= ev.endsAtEpochMin) {
      ev.endedEmitted = true;
      emitEvent(state, events, {
        type: "WEATHER_ENDED",
        h3Index: ev.targetH3,
        summary: `World event ${ev.kind} subsided`,
        data: { kind: ev.kind },
      });
    }
  }
}

function emitPrecursorAlerts(
  state: WorldState,
  ev: ActiveWorldEvent,
  catalogue: CatalogueData,
  events: DomainEvent[],
): void {
  const leadHours = Math.max(1, Math.round((ev.startedAtEpochMin - state.clock.epochMin) / 60));
  emitEvent(state, events, {
    type: "WEATHER_PRECURSOR",
    h3Index: ev.targetH3,
    summary: `Barometric/spectral precursor: ${ev.kind} expected in ~${leadHours}h`,
    data: { kind: ev.kind, leadHours },
  });
  for (const agent of Object.values(state.agents)) {
    if (agent.lifecycleState !== "ACTIVE") {
      continue;
    }
    const leadCap = computeUnitPrecursorLeadHours(state, agent.agentId, catalogue);
    if (leadCap >= leadHours) {
      pushWakeTrigger(agent, "W4_CRITICAL_THRESHOLD");
      markDirtyAgent(state, agent.agentId);
    }
  }
}

function computeUnitPrecursorLeadHours(
  state: WorldState,
  agentId: string,
  catalogue: CatalogueData,
): number {
  const agent = state.agents[agentId];
  if (!agent) {
    return 0;
  }
  let lead = computeChassisStats(agent, catalogue).precursorLeadHours;
  for (const s of Object.values(state.structures)) {
    if (!isNodeAuthorizedForStructure(agent, s) || s.status !== "OPERATIONAL") {
      continue;
    }
    const design = catalogue.designs[s.template];
    if (!design) {
      continue;
    }
    for (const ch of design.channels) {
      if (ch.type === "SensorPrecursor") {
        lead = Math.max(lead, ch.precursorLeadHours);
      }
    }
  }
  return lead;
}

function activateWorldEvent(
  state: WorldState,
  ev: ActiveWorldEvent,
  events: DomainEvent[],
): void {
  if (ev.kind === "orbital_debris_reentry") {
    handleOrbitalDebrisImpact(state, ev, events);
    return;
  }
  if (ev.kind === "acid_monsoon") {
    floodLowFords(state, ev.endsAtEpochMin);
  }
  if (ev.kind === "subsurface_collapse") {
    exposeSubsurfaceCache(state, ev, events);
    return;
  }
  emitEvent(state, events, {
    type: "WEATHER_STARTED",
    summary: `Weather front active: ${ev.kind} (severity ${ev.severity.toFixed(1)})`,
    data: { kind: ev.kind, severity: ev.severity },
  });
  for (const agent of Object.values(state.agents)) {
    if (agent.lifecycleState === "ACTIVE") {
      pushWakeTrigger(agent, "W4_CRITICAL_THRESHOLD");
    }
  }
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
  ev: ActiveWorldEvent,
  events: DomainEvent[],
): void {
  const h3List = Object.keys(state.cells);
  const chosenH3 = ev.targetH3 ?? pickRandomPassableH3(state, h3List);
  const cell = chosenH3 ? state.cells[chosenH3] : undefined;
  if (!cell) {
    return;
  }
  addMaterial(cell.resources, "scrap_steel", 180);
  addMaterial(cell.resources, "copper", 24);
  cell.poi = {
    type: "orbital_debris_crater",
    precisionPartsCache: 2,
  };
  markDirtyCell(state, cell.h3Index);
  emitEvent(state, events, {
    type: "ORBITAL_DEBRIS_IMPACT",
    h3Index: cell.h3Index,
    summary: `Orbital debris impacted h3:${cell.h3Index} — crater holds alloy scrap and precision_parts`,
  });
  for (const agent of Object.values(state.agents)) {
    if (agent.lifecycleState === "ACTIVE") {
      pushWakeTrigger(agent, "W4_CRITICAL_THRESHOLD");
    }
  }
}

function exposeSubsurfaceCache(
  state: WorldState,
  ev: ActiveWorldEvent,
  events: DomainEvent[],
): void {
  const cell = ev.targetH3 ? state.cells[ev.targetH3] : undefined;
  if (!cell) {
    return;
  }
  const roll = nextChance(state.rngState, 0.5);
  state.rngState = roll.nextState;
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
    summary: `Subsurface collapse at h3:${cell.h3Index} exposed buried technical cache`,
  });
}

function pickRandomPassableH3(state: WorldState, keys: readonly string[]): string | undefined {
  const passable = keys.filter((k) => {
    const c = state.cells[k];
    return c !== undefined && !c.isWater;
  });
  if (passable.length === 0) {
    return undefined;
  }
  const idx = nextInt(state.rngState, 0, passable.length - 1);
  state.rngState = idx.nextState;
  return passable[idx.value];
}
