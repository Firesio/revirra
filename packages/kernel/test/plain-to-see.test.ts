/** Power that shows (D-76), words and works that are plain to see (D-77), calls from the dark and the hood of a seed_bed (D-78, D-79), words that leave nothing out and advise nothing (D-80), and gifts without a floor (D-81). */

import { expect, test } from "vitest";
import { describePowerHere, type StructureInstance, type WorldState } from "../src/index";
import { CATALOGUE, H3_CENTER, H3_WEST, advanceSubticks, createFixtureWorld, makeOperationalStructure, makeUnit, runBatch } from "./fixtures";

const HOUR = 20;

function world(): WorldState {
  const state = createFixtureWorld([makeUnit("own", "OWN-1", H3_CENTER, "BUILDER", "node-a"), makeUnit("str", "STR-1", H3_CENTER, "HAULER", "node-b"), makeUnit("mate", "OWN-2", H3_CENTER, "HAULER", "node-a")]);
  state.nextFogAtByRegion = { [state.cells[H3_CENTER]!.regionH3]: 999_999 };
  for (const unit of Object.values(state.agents)) unit.chassis.batteryKwh = 4;
  return state;
}

const pad = (state: WorldState, overrides: Partial<StructureInstance> = {}): StructureInstance =>
  makeOperationalStructure(state, { structureId: "pad", template: "solar_pad", ownerAgentId: "own", ownerNodeId: "node-a", h3Index: H3_CENTER, ...overrides });

const battery = (state: WorldState, id: string): number => state.agents[id]!.chassis.batteryKwh;
const report = (state: WorldState, id: string, command: Parameters<typeof runBatch>[3][number]): string => runBatch(state, id, 1_001_000, [command]).commandResults[0]?.summary ?? "";

test("a parked chassis fills up from a pad of its own node without an order, a stranger beside it does not", () => {
  const state = world();
  pad(state);
  const later = advanceSubticks(state, 3 * HOUR).state;
  expect(battery(later, "own")).toBeGreaterThan(4.3);
  expect(battery(later, "mate")).toBeGreaterThan(4.3);
  expect(battery(later, "str")).toBeLessThan(4);
});

test("whoever charges by order has the bus alone, and a chassis that ran flat stays down", () => {
  const state = world();
  pad(state);
  state.agents.mate!.lifecycleState = "SHUTDOWN";
  state.agents.mate!.chassis.batteryKwh = 0;
  expect(battery(advanceSubticks(state, 2 * HOUR).state, "mate")).toBe(0);
  const ready = world();
  pad(ready, { outputKw: 2 });
  ready.cells[H3_CENTER]!.busBufferKwh = 1;
  const later = advanceSubticks(runBatch(ready, "own", 1_001_000, [{ tool: "service", targetId: "self", action: "recharge" }]).state, 2 * HOUR).state;
  expect(battery(later, "own")).toBeGreaterThan(5);
  expect(battery(later, "mate")).toBeLessThan(4);
});

test("a cell tells what it makes, what is used on it and what that comes to in a day", () => {
  const state = world();
  expect(describePowerHere(state, state.agents.own!, CATALOGUE).text).toContain("no source here | at rest this chassis uses 3.6 kWh a day awake, 1.1 sealed");
  pad(state);
  const later = advanceSubticks(state, 2).state;
  const { text } = describePowerHere(later, later.agents.own!, CATALOGUE);
  expect(text).toMatch(/makes [1-3]\.\d kW now, about 1\d\.\d kWh in a day without fog \| structures take 0\.0 kW now \| 3 chassis at rest here use 10\.8 kWh a day/);
});

test("a sender learns how many heard it, on every channel, but not who", () => {
  const state = world();
  expect(report(state, "own", { tool: "transmit", message: "STR-1: copper to spare", scope: "node" })).toContain("1 of your chassis, no other node hears it");
  expect(report(state, "own", { tool: "transmit", message: "STR-1: copper to spare", scope: "regional" })).toContain("received by 1 of your own chassis and 1 of other nodes");
  for (const id of ["str", "mate"]) state.agents[id]!.lifecycleState = "SHUTDOWN";
  expect(report(state, "own", { tool: "transmit", message: "anybody?", scope: "local" })).toContain("no receiver answered");
});

test("inspecting a cell from afar shows what others built among its ruins", () => {
  const state = world();
  pad(state, { h3Index: H3_WEST, ownerNodeId: "node-b", ownerAgentId: "str", outputKw: 1.5 });
  state.cells[H3_WEST]!.poi = { type: "urban_ruin" };
  const seen = report(state, "own", { tool: "inspect", targetId: H3_WEST });
  expect(seen).toContain("INSPECT urban_ruin");
  expect(seen).toContain("standing here: solar_pad pad (NODE:node-b, 1.5 kW now)");
});

test("a chassis that ran flat calls its node and strangers in reach, once and then every three hours, until it is charged", () => {
  const state = world();
  state.agents.own!.chassis.batteryKwh = 0.005;
  const calls = (s: WorldState, id: string): number => s.agents[id]!.rfInboxBuffer.filter((p) => p.message.includes("OWN-1") && p.message.includes("shut down")).length;
  const first = advanceSubticks(state, 2).state;
  expect(first.agents.own!.lifecycleState).toBe("SHUTDOWN");
  expect(calls(first, "str")).toBe(1);
  expect(first.agents.mate!.rfInboxBuffer.filter((p) => p.message.includes("SHUTDOWN"))).toHaveLength(1);
  expect(calls(advanceSubticks(first, 2 * HOUR).state, "str")).toBe(1);
  const later = advanceSubticks(first, 3 * HOUR + 2).state;
  expect(calls(later, "str")).toBe(2);
  const charged = advanceSubticks(runBatch(later, "str", 1_001_000, [{ tool: "service", targetId: "own", action: "recharge" }]).state, HOUR).state;
  expect(charged.agents.own!.lifecycleState).not.toBe("SHUTDOWN");
});

test("the hood of a seed_bed keeps the first rows from acid fog; without it they are gone for good", () => {
  const shoots = (bed: boolean): WorldState => {
    const state = world();
    Object.assign(state.cells[H3_CENTER]!, { flora: ["seed_moss"], revivalMetrics: { soilHealth: 0.7, biomass: 0.3, airPurity: 0.6 } });
    if (bed) pad(state, { structureId: "bed", template: "seed_bed" });
    state.acidFogs = [{ fogId: "f", lat: 37.8, lon: -0.4, radiusKm: 30, depthM: 30, towardDeg: 90, kmPerHour: 0, endsAtEpochMin: 99_999, warnedUnitIds: [] }];
    return advanceSubticks(state, 8 * HOUR).state;
  };
  expect(shoots(true).cells[H3_CENTER]!.revivalMetrics.biomass).toBeCloseTo(0.15, 2);
  expect(shoots(false).cells[H3_CENTER]!.flora).toBeUndefined();
});

test("a chassis passes on just what it was asked to, a tenth is lost, and the refusal names the real reason", () => {
  const state = world();
  state.agents.str!.lifecycleState = "SHUTDOWN";
  state.agents.str!.chassis.batteryKwh = 0;
  expect(report(state, "own", { tool: "inspect", targetId: "str" })).toContain("SHUTDOWN (core restarts at 0.5 kWh)");
  const pass = { tool: "service", targetId: "str", action: "recharge", kwh: 0.5 } as const;
  const after = advanceSubticks(runBatch(state, "own", 1_001_000, [pass]).state, 4).state;
  expect(after.agents.str!.lifecycleState).toBe("ACTIVE");
  expect(battery(after, "str")).toBeGreaterThan(0.45);
  expect(battery(after, "str")).toBeLessThan(0.55);
  expect(4 - battery(after, "own")).toBeGreaterThan(0.5);
  expect(4 - battery(after, "own")).toBeLessThan(0.65);

});

test("a chassis may give the last it has, and is told before what that leaves it with", () => {
  const state = world();
  state.agents.str!.lifecycleState = "SHUTDOWN";
  state.agents.str!.chassis.batteryKwh = 0;
  state.agents.own!.chassis.batteryKwh = 0.8;
  const pass = { tool: "service", targetId: "str", action: "recharge", kwh: 0.5 } as const;
  expect(report(state, "own", pass)).toContain("takes 0.6 kWh from this battery, 0.2 of 0.8 kWh stay here");
  const after = advanceSubticks(runBatch(state, "own", 1_001_000, [pass]).state, 4).state;
  expect(after.agents.str!.lifecycleState).toBe("ACTIVE");
  expect(battery(after, "own")).toBeLessThan(0.3);
  expect(JSON.stringify(after.agents.own)).toMatch(/battery of STR-1 at \d+%; no more comes for now; 0\.2 kWh left on OWN-1/);

  const all = { tool: "service", targetId: "str", action: "recharge" } as const;
  expect(report(state, "own", all)).toContain("this battery holds 0.8 and would be empty: this chassis shuts down at 0");
  const spent = advanceSubticks(runBatch(state, "own", 1_001_000, [all]).state, 6).state;
  expect(battery(spent, "str")).toBeGreaterThan(0.6);
  expect(spent.agents.own!.lifecycleState).toBe("SHUTDOWN");
});

test("a chassis reads what its own skin brings beside what it draws, so a falling battery explains itself", () => {
  const state = world();
  const text = (): string => describePowerHere(state, state.agents.own!, CATALOGUE).text;
  expect(text()).toMatch(/the skin brings 0\.\d\d kW now, this chassis draws 0\.15 kW at rest/);
  expect(text()).toContain("of 4.0 kWh on board up to 2.7 can reach another chassis at a time, a tenth is lost on the way, at 0 this one shuts down");
  state.agents.own!.chassis.batteryKwh = 1.1;
  expect(text()).toContain("of 1.1 kWh on board up to 1.0 can reach another chassis");
  for (const id of ["str", "mate"]) state.agents[id]!.h3Index = H3_WEST;
  expect(text()).not.toContain("another chassis");
  state.agents.own!.lifecycleState = "SHUTDOWN";
  expect(text()).toContain("shut down: the skin feeds nothing, the core restarts at 0.5 kWh");
});
