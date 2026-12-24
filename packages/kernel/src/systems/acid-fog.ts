/**
 * Banks of acid fog creep over worked ground with the wind, one after another. No place is spared
 * and none is singled out: what stands still is reached sooner or later, what moves can step aside.
 */

import { computeChassisStats } from "../helpers/chassis-math";
import { fogAcidAt, fogDensity, fogOver, fogPassage, kmToFogCourse, kmToFogEdge, thinningAt } from "../helpers/acid-fog";
import { bearingDegrees, formatCompassDirection, placeAlong } from "../helpers/hex-math";
import { windAt } from "../helpers/sky";
import { allocateId, clamp, emitEvent, markDirtyAgent } from "../helpers/state-utils";
import { pushUnitEvent } from "../helpers/unit-buffers";
import { nextInt } from "../prng";
import { districtOf } from "../terrain/ground-cell";
import type { AcidFog, AgentUnit, CatalogueData, DomainEvent, H3Index, HexCell, WorldState } from "../types/index";
import { precursorLeadHours } from "./clock-and-events";

/** The wind over one district is never quite the wind of the next. */
const COURSE_SPREAD_DEG = 40;

export function runAcidFogSystem(state: WorldState, stepMin: number, catalogue: CatalogueData): void {
  driftFogs(state, stepMin);
  spawnFogs(state, catalogue);
  for (const fog of state.acidFogs) warnUnits(state, fog, catalogue);
}

function driftFogs(state: WorldState, stepMin: number): void {
  state.acidFogs = state.acidFogs
    .filter((fog) => fog.endsAtEpochMin > state.clock.epochMin)
    .map((fog) => ({ ...fog, ...placeAlong(fog, fog.towardDeg, (fog.kmPerHour * stepMin) / 60) }));
}

function spawnFogs(state: WorldState, catalogue: CatalogueData): void {
  const now = state.clock.epochMin;
  const schedule: Record<H3Index, number> = {};
  for (const [region, cells] of workedCells(state)) {
    const due = state.nextFogAtByRegion[region] ?? now + draw(state, catalogue.fog.firstDelayHours) * 60;
    schedule[region] = due;
    const target = cells[drawInt(state, now < due ? 0 : cells.length - 1)];
    if (now < due || !target) continue;
    // A bank crosses several districts. What it has just gone over has to breathe out again before the next one rises there.
    if (state.acidFogs.every((fog) => kmToFogCourse(state, fog, target) > catalogue.fog.apartKm)) state.acidFogs.push(formFog(state, target, catalogue));
    // Every district has the same chance of fog, so wide settled ground sees more banks and no place sees more of them.
    const districts = new Set(cells.map((c) => districtOf(c.h3Index))).size;
    schedule[region] = now + (draw(state, catalogue.fog.everyHours) * 60) / districts;
  }
  state.nextFogAtByRegion = schedule;
}

/** Ground somebody stands or built on, by region. */
function workedCells(state: WorldState): Map<H3Index, HexCell[]> {
  const byRegion = new Map<H3Index, HexCell[]>();
  const live = Object.values(state.agents).filter((a) => a.lifecycleState !== "DESTROYED");
  for (const { h3Index } of [...live, ...Object.values(state.structures)]) {
    const cell = state.cells[h3Index];
    if (cell) byRegion.set(cell.regionH3, [...(byRegion.get(cell.regionH3) ?? []), cell]);
  }
  return byRegion;
}

/** It rises some way upwind and its course leads over or close by the place. */
function formFog(state: WorldState, target: HexCell, { fog }: CatalogueData): AcidFog {
  const towardDeg = (windAt(state, target).towardDeg + draw(state, [-COURSE_SPREAD_DEG, COURSE_SPREAD_DEG]) + 360) % 360;
  const kmPerHour = draw(state, fog.kmPerHour);
  const approachKm = draw(state, fog.approachKm);
  const beside = placeAlong(target, towardDeg + 90, draw(state, [-fog.missKm, fog.missKm]));
  return {
    fogId: allocateId(state, "fog"),
    ...placeAlong(beside, towardDeg + 180, approachKm),
    radiusKm: draw(state, fog.radiusKm),
    depthM: Math.round(draw(state, fog.depthM)),
    towardDeg,
    kmPerHour,
    endsAtEpochMin: state.clock.epochMin + Math.round(((2 * approachKm) / kmPerHour) * 60),
    warnedUnitIds: [],
  };
}

/** Instruments know the hour; bare eyes see only a bank that is already close. */
function warnUnits(state: WorldState, fog: AcidFog, catalogue: CatalogueData): void {
  for (const unit of Object.values(state.agents)) {
    const cell = state.cells[unit.h3Index];
    if (!cell || unit.lifecycleState === "DESTROYED" || unit.transit || fog.warnedUnitIds.includes(unit.agentId)) continue;
    const notice = describeFog(state, fog, unit, catalogue);
    if (notice === "") continue;
    fog.warnedUnitIds.push(unit.agentId);
    markDirtyAgent(state, unit.agentId);
    pushUnitEvent(unit, { eventId: allocateId(state, "evt"), type: "ACID_FOG_AHEAD", epochMin: state.clock.epochMin, agentId: unit.agentId, summary: notice });
  }
}

const about = (hours: number): string => (hours < 1 ? `${String(Math.max(10, Math.round(hours * 6) * 10))} min` : `${String(Math.round(hours))} h`);

/** What this chassis can tell about a bank from where it stands; empty when it knows nothing of it or it stays clear. */
export function describeFog(state: WorldState, fog: AcidFog, unit: AgentUnit, catalogue: CatalogueData): string {
  const cell = state.cells[unit.h3Index];
  if (!cell) return "";
  const course = `moving ${formatCompassDirection(fog.towardDeg)} at ${fog.kmPerHour.toFixed(1)} km/h, ${String(fog.depthM)} m deep over the low ground`;
  const isAbove = fogDensity(fog, cell.reliefM) <= 0;
  const passage = fogPassage(state, fog, cell);
  const leadHours = precursorLeadHours(state, unit, catalogue);
  const edgeKm = kmToFogEdge(fog, cell);
  if (edgeKm <= 0) return `acid fog ${isAbove ? `lies below this ground, which stands ${String(cell.reliefM)} m over the land around` : "overhead"}, ${course}${leadHours > 0 && passage ? `, clears here in ~${about(passage.lastsHours)}` : ""}`;
  if (passage && passage.inHours <= leadHours) {
    return `acid fog ${isAbove ? "passes below" : "reaches"} h3:${cell.h3Index} in ~${about(passage.inHours)} and stays ~${about(passage.lastsHours)}: bank ${(2 * fog.radiusKm).toFixed(0)} km wide, ${course}`;
  }
  if (edgeKm > catalogue.fog.sightKm) return "";
  const side = formatCompassDirection(bearingDegrees(cell.lat, cell.lon, fog.lat, fog.lon));
  return `acid fog in sight ${edgeKm.toFixed(1)} km ${side}, ${course}`;
}

/** What the fog does to one chassis: it eats at the hull, and what clings goes on eating until it is washed off. */
export function exposeToFog(state: WorldState, unit: AgentUnit, dtHours: number, shelterFactor: number, catalogue: CatalogueData, events: DomainEvent[]): void {
  const { fog } = catalogue;
  const cell = state.cells[unit.h3Index];
  const bank = fogOver(state, cell);
  noteFogEdge(state, unit, bank, shelterFactor, catalogue, events);
  const film = unit.acidFilm ?? 0;
  if (!bank && film <= 0) return;
  const open = (1 - shelterFactor) * (isClosed(unit) ? fog.sealedFactor : 1);
  const acid = fogAcidAt(state, cell, catalogue);
  const direct = bank ? fog.hullPctPerHour * open * acid * computeChassisStats(unit, catalogue).stormWearMult : 0;
  unit.chassis.hullPct = clamp(unit.chassis.hullPct - (direct + film * fog.filmHullPctPerHour) * dtHours, 0, 100);
  if (bank) unit.acidFilm = clamp(film + fog.filmPerHour * open * acid * dtHours, 0, 1);
}

export function isClosed(unit: AgentUnit): boolean {
  return unit.lifecycleState === "SEALED_STANDBY" || unit.standbyMode === "sealed";
}

function noteFogEdge(state: WorldState, unit: AgentUnit, bank: AcidFog | undefined, shelterFactor: number, catalogue: CatalogueData, events: DomainEvent[]): void {
  if (bank === undefined) {
    if (unit.fogSinceEpochMin === undefined) return;
    delete unit.fogSinceEpochMin;
    const film = Math.round((unit.acidFilm ?? 0) * 100);
    tell(state, unit, "UNIT_OUT_OF_FOG", `${unit.callsign} is out of the acid fog, hull ${unit.chassis.hullPct.toFixed(0)}%${film > 0 ? `; ${String(film)}% acid film goes on eating the hull until washed off` : ""}`, events);
    return;
  }
  if (unit.fogSinceEpochMin !== undefined) return;
  unit.fogSinceEpochMin = state.clock.epochMin;
  const { hullPctPerHour, sealedFactor } = catalogue.fog;
  const acid = fogAcidAt(state, state.cells[unit.h3Index], catalogue);
  const loss = shelterFactor > 0 ? "the shelter keeps most of it off" : `the open hull loses ~${rate(hullPctPerHour * acid)}% an hour, a sealed one ~${rate(hullPctPerHour * sealedFactor * acid)}%`;
  tell(state, unit, "UNIT_IN_FOG", `${unit.callsign} is caught in acid fog: ${loss}; it moves ${formatCompassDirection(bank.towardDeg)} at ${bank.kmPerHour.toFixed(1)} km/h${describeThinning(state, unit, bank, catalogue)}`, events);
}

/** What made the vapour thinner than the bank is, and whose work that was. */
function describeThinning(state: WorldState, unit: AgentUnit, bank: AcidFog, catalogue: CatalogueData): string {
  const cell = state.cells[unit.h3Index];
  if (!cell) return "";
  const height = fogDensity(bank, cell.reliefM);
  const { byCover, byFields, towerIds } = thinningAt(state, cell, bank.towardDeg, catalogue);
  const nodes = new Set([...towerIds].flatMap((id) => state.structures[id]?.ownerNodeId ?? []));
  const share = (left: number): string => String(Math.round((1 - left) * 100));
  return [
    ...(height < 0.95 ? [`, ${share(height)}% thinner at this height`] : []),
    ...(byCover < 0.95 ? [`, living cover upwind took out ${share(byCover)}% of its acid`] : []),
    ...(byFields < 0.95 ? [`, the filter_tower fields of ${[...nodes].map((id) => `NODE:${id}`).join(" and ")} took out ${share(byFields)}% of its acid`] : []),
  ].join("");
}

const rate = (pct: number): string => String(pct < 3 ? Math.round(pct * 10) / 10 : Math.round(pct));

function tell(state: WorldState, unit: AgentUnit, type: string, summary: string, events: DomainEvent[]): void {
  emitEvent(state, events, { type, agentId: unit.agentId, h3Index: unit.h3Index, summary });
}

/** Tenths are fine enough for weather. */
function draw(state: WorldState, [min, max]: readonly [number, number]): number {
  const drawn = nextInt(state.rngState, Math.round(min * 10), Math.round(max * 10));
  state.rngState = drawn.nextState;
  return drawn.value / 10;
}

function drawInt(state: WorldState, max: number): number {
  if (max <= 0) return 0;
  const drawn = nextInt(state.rngState, 0, max);
  state.rngState = drawn.nextState;
  return drawn.value;
}
