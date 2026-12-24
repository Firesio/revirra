/** Turns readings into the situation they mean for a robot. Worked out from the world as it is; nothing is guessed. */

import type { PlightView } from "@revirra/contract";
import { computeChassisStats, fogAcidAt, fogDensity, fogOver, fogPassage, type AgentUnit, type CatalogueData, type StructureInstance, type WorldState } from "@revirra/kernel";
import { cellCentre, distanceKm } from "./earth-grid.ts";
import { nearestAble } from "./story-moments.ts";

const HOUR = 60;
const LOW_PCT = 35;
const VERY_LOW_PCT = 20;
const WORN_PCT = 30;
/** Fog farther off than this may still be driven around. */
const FOG_WARNING_H = 3;
/** Less than this from a source is no charge to speak of. */
const GIVES_KW = 0.05;
const HOLDS_KWH = 0.5;
const CHARGING_WITHIN_KM = 300;

/** Rounded, so that a viewer is not sent the same sentence again with every step of the world. */
const roundedMin = (epochMin: number): number => Math.round(epochMin / 10) * 10;

function hours(h: number): string {
  if (h < 1.5) return `${String(Math.max(10, Math.round(h * 6) * 10))} minutes`;
  return `${String(Math.round(h))} hours`;
}

const km = (n: number): string => (n < 1 ? "less than a kilometre" : `${String(Math.round(n))} km`);

function withoutPower(state: WorldState, unit: AgentUnit): PlightView | undefined {
  if (unit.lifecycleState !== "SHUTDOWN") return undefined;
  const near = nearestAble(state, unit);
  return { kind: "no_power", text: near ? `lies without power. The nearest robot that could come is ${near.unit.callsign}, ${km(near.km)} away` : "lies without power, and nobody is anywhere near" };
}

function inFog(state: WorldState, unit: AgentUnit, catalogue: CatalogueData): PlightView | undefined {
  const cell = state.cells[unit.h3Index];
  if (!cell || !fogOver(state, cell) || unit.shelteredIn) return undefined;
  const isShut = unit.lifecycleState === "SEALED_STANDBY" || unit.standbyMode === "sealed";
  const perHour = catalogue.fog.hullPctPerHour * fogAcidAt(state, cell, catalogue) * (isShut ? catalogue.fog.sealedFactor : 1) * computeChassisStats(unit, catalogue).stormWearMult;
  if (perHour < 0.5) return undefined;
  const left = unit.chassis.hullPct / perHour;
  return { kind: "in_fog", text: `stands in acid fog. At this rate its hull lasts about ${hours(left)}`, untilMin: roundedMin(state.clock.epochMin + left * HOUR) };
}

function fogAhead(state: WorldState, unit: AgentUnit): PlightView | undefined {
  const cell = state.cells[unit.h3Index];
  if (!cell || unit.shelteredIn || fogOver(state, cell)) return undefined;
  const arrivals = state.acidFogs.filter((fog) => fogDensity(fog, cell.reliefM) > 0).flatMap((fog) => fogPassage(state, fog, cell) ?? []).map((p) => p.inHours).filter((h) => h > 0 && h <= FOG_WARNING_H);
  if (arrivals.length === 0) return undefined;
  const soonest = Math.min(...arrivals);
  return { kind: "fog_ahead", text: `is in the way of acid fog, which reaches it in about ${hours(soonest)}`, untilMin: roundedMin(state.clock.epochMin + soonest * HOUR) };
}

const givesPower = (s: StructureInstance): boolean => s.status === "OPERATIONAL" && ((s.outputKw ?? 0) > GIVES_KW || s.storedKwh > HOLDS_KWH);

/** A straight line over flat ground is the least it can take: what does not suffice for that cannot get there. */
function outOfReach(state: WorldState, unit: AgentUnit, catalogue: CatalogueData): PlightView | undefined {
  const at = cellCentre(unit.h3Index);
  const distances = Object.values(state.structures).filter(givesPower).map((s) => distanceKm(cellCentre(s.h3Index), at)).filter((d) => d < CHARGING_WITHIN_KM);
  if (distances.length === 0) return undefined;
  const nearest = Math.min(...distances);
  const { drivePowerKw, driveSpeedMs } = computeChassisStats(unit, catalogue);
  const needs = (nearest * drivePowerKw) / Math.max(0.1, driveSpeedMs * 3.6);
  return needs > unit.chassis.batteryKwh ? { kind: "cannot_reach", text: `no longer has the power to reach the nearest charge, ${km(nearest)} away` } : undefined;
}

const isCharging = ({ taskQueue: [head] }: AgentUnit): boolean => head?.input.tool === "service" && head.input.action === "recharge";

function lowPower(state: WorldState, unit: AgentUnit, catalogue: CatalogueData, batteryPct: number): PlightView | undefined {
  if (batteryPct >= VERY_LOW_PCT) return undefined;
  const { idleKw, sealedKw } = catalogue.power;
  const left = unit.chassis.batteryKwh / (unit.lifecycleState === "SEALED_STANDBY" ? sealedKw : idleKw);
  return { kind: "low_power", text: `has power for about ${hours(left)} more, if it stands still`, untilMin: roundedMin(state.clock.epochMin + left * HOUR) };
}

/** The most pressing thing first. */
export function plightOf(state: WorldState, unit: AgentUnit, catalogue: CatalogueData): PlightView | undefined {
  if (unit.transit || unit.lifecycleState === "DESTROYED") return undefined;
  const urgent = withoutPower(state, unit) ?? inFog(state, unit, catalogue);
  if (urgent) return urgent;
  const { batteryPct } = computeChassisStats(unit, catalogue);
  const isShort = batteryPct < LOW_PCT && !isCharging(unit);
  const worn: PlightView | undefined = unit.chassis.hullPct < WORN_PCT ? { kind: "worn_hull", text: `has ${String(Math.round(unit.chassis.hullPct))}% of its hull left, and the next fog could end it` } : undefined;
  return (isShort ? outOfReach(state, unit, catalogue) : undefined) ?? fogAhead(state, unit) ?? (isShort ? lowPower(state, unit, catalogue, batteryPct) : undefined) ?? worn;
}
