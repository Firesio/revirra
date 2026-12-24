/** What a cell makes, what is used on it, and what that comes to in a day: figures, no advice. */

import { clearDayKwh, meanProducerKw } from "../channels/power-channels";
import type { AgentUnit, CatalogueData, HexCell, PowerProducerChannelSpec, StructureInstance, WorldState } from "../types/index";
import { computeChassisStats } from "./chassis-math";
import { VENT_INDEX } from "./landmarks";
import { formatAmount } from "./cargo-rack";
import { carriedKwh } from "./electrolyte";
import { getMaterialQty } from "./state-utils";
import { passableKwh } from "./unit-power";
import { computeChassisSolarKw } from "./skin-power";
import { busOutputKw, heldOnBusKwh, producersOnBus } from "./cell-bus";

/** Output drifts with the sun: it is told again after this long. */
const REFRESH_MIN = 360;

function restKw(unit: AgentUnit, { power }: CatalogueData): number {
  if (unit.lifecycleState === "SEALED_STANDBY") return power.sealedKw;
  return unit.lifecycleState === "ACTIVE" ? power.idleKw : 0;
}

function describeSkin(state: WorldState, unit: AgentUnit, catalogue: CatalogueData): string {
  if (unit.lifecycleState === "SHUTDOWN") return `shut down: the skin feeds nothing, the core restarts at ${String(catalogue.power.restartKwh)} kWh`;
  const kw = computeChassisSolarKw(state, unit, computeChassisStats(unit, catalogue).solarPeakW, catalogue);
  return `the skin brings ${kw.toFixed(2)} kW now, this chassis draws ${String(restKw(unit, catalogue))} kW at rest${describeAboard(unit, catalogue)}${describePort(state, unit)}`;
}

function describeAboard({ inventory }: AgentUnit, catalogue: CatalogueData): string {
  const kwh = carriedKwh(inventory, catalogue);
  return kwh >= 0.05 ? ` | ${kwh.toFixed(1)} kWh in the charged_electrolyte aboard` : "";
}

/** A gauge, read every day; a manual is read once. */
function describePort(state: WorldState, unit: AgentUnit): string {
  const hasCompany = Object.values(state.agents).some((a) => a.agentId !== unit.agentId && a.h3Index === unit.h3Index && !a.transit && a.lifecycleState !== "DESTROYED");
  if (!hasCompany) return "";
  return ` | of ${unit.chassis.batteryKwh.toFixed(1)} kWh on board up to ${passableKwh(unit).toFixed(1)} can reach another chassis at a time, a tenth is lost on the way, at 0 this one shuts down`;
}

/** Fuel is worth telling from a day's burning on. */
const FUEL_FROM_HOURS = 12;

/** What the ground holds for one kind of source, as an instrument would read it; empty when it holds nothing for it. */
function describeYield(state: WorldState, unit: AgentUnit, cell: HexCell, name: string, spec: PowerProducerChannelSpec): string {
  if (spec.kind === "geothermal" && cell.geothermalIndex < VENT_INDEX) return "";
  if (spec.kind !== "fuel_burn") return `a ${name} about ${clearDayKwh(state, cell, spec).toFixed(0)} kWh a day`;
  const fuel = spec.fuelMaterial;
  const kg = fuel ? getMaterialQty(cell.resources, fuel) + getMaterialQty(cell.groundItems, fuel) + getMaterialQty(unit.inventory, fuel) : 0;
  const hours = kg / (spec.fuelKgPerHour ?? 1);
  return fuel && hours >= FUEL_FROM_HOURS ? `the ${formatAmount(fuel, kg)} here run a ${name} for ${hours.toFixed(0)} h at ${String(spec.baseKw)} kW` : "";
}

/** What could be drawn from this ground that nothing draws yet. */
function describeUntapped(state: WorldState, unit: AgentUnit, tapped: readonly StructureInstance[], catalogue: CatalogueData): string {
  const cell = state.cells[unit.h3Index];
  if (!cell) return "";
  const yields = Object.values(catalogue.designs).flatMap((design) => {
    const spec = design.channels.find((c) => c.type === "PowerProducer");
    if (spec?.type !== "PowerProducer" || design.comesWithPod || tapped.some((s) => s.template === design.id && s.h3Index === cell.h3Index)) return [];
    return describeYield(state, unit, cell, design.id, spec) || [];
  });
  return yields.length > 0 ? ` | untapped on this ground: ${yields.join(", ")}` : "";
}

const isDown = (s: StructureInstance): boolean => (s.outputKw ?? 0) <= 0;

export function describePowerHere(state: WorldState, unit: AgentUnit, catalogue: CatalogueData): { text: string; key: string } {
  const { power } = catalogue;
  const producers = producersOnBus(state, unit.h3Index, catalogue);
  const day = (kw: number): string => (kw * 24).toFixed(1);
  const skin = describeSkin(state, unit, catalogue);
  const hours = `${String(Math.floor(state.clock.epochMin / REFRESH_MIN))}|${describePort(state, unit) ? "company" : ""}`;
  const untapped = describeUntapped(state, unit, producers, catalogue);
  if (producers.length === 0) {
    return { text: `no source here | at rest this chassis uses ${day(power.idleKw)} kWh a day awake, ${day(power.sealedKw)} sealed | ${skin}${untapped}`, key: `none|${unit.h3Index}|${unit.lifecycleState}|${hours}` };
  }
  const resting = Object.values(state.agents).filter((a) => a.h3Index === unit.h3Index && !a.transit && restKw(a, catalogue) > 0);
  const restSum = resting.reduce((sum, a) => sum + restKw(a, catalogue), 0);
  const takes = state.cells[unit.h3Index]?.busTakesKw ?? 0;
  const spills = state.cells[unit.h3Index]?.busSpillsKw ?? 0;
  const perDay = producers.reduce((sum, s) => sum + meanProducerKw(state, s, catalogue), 0);
  const text = [
    `makes ${(busOutputKw(state, unit.h3Index, catalogue) ?? 0).toFixed(1)} kW now, about ${day(perDay)} kWh in a day without fog`,
    `structures take ${takes.toFixed(1)} kW now`,
    `${String(resting.length)} chassis at rest here use ${day(restSum)} kWh a day`,
    `${heldOnBusKwh(state, unit, catalogue).toFixed(1)} kWh in store`,
    ...(spills > 0 ? [`${spills.toFixed(1)} kW now finds nothing that takes it`] : []),
    skin,
  ].join(" | ");
  const running = producers.map((s) => `${s.structureId}${isDown(s) ? "-" : ""}`).join();
  return { text: `${text}${untapped}`, key: `${unit.h3Index}|${running}|${String(resting.length)}|${unit.lifecycleState}|${spills > 0 ? "spills" : ""}|${hours}` };
}
