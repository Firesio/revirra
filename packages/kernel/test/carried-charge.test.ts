/** Charge that can be carried (D-90). */

import { expect, test } from "vitest";
import { carriedKwh, drawCarriedKwh, fillTanks, leakCarriedCharge } from "../src/helpers/electrolyte";
import { describePowerHere, stepKernel, type WorldState } from "../src/index";
import { CATALOGUE, H3_CENTER, H3_EAST, H3_NORTH, advanceSubticks, createFixtureWorld, makeOperationalStructure, makeUnit, runBatch } from "./fixtures";

const { electrolyte } = CATALOGUE.power;
const ADVICE = /should|better|consider|recommend|try /;

const world = (): WorldState => createFixtureWorld([makeUnit("a", "A-1", H3_CENTER, "HAULER", "node-a"), makeUnit("b", "B-1", H3_NORTH, "HAULER", "node-b")]);
const turbine = (state: WorldState) => makeOperationalStructure(state, { structureId: "t", template: "wind_turbine", ownerAgentId: "a", ownerNodeId: "node-a", h3Index: H3_CENTER, storageInventory: { spent_electrolyte: 50 } });
const eventsOf = (state: WorldState, unit: string): string => state.agents[unit]!.pendingEvents.map((e) => e.summary).join("\n");

test("a tank takes only what is left over, loses a part as heat and never makes liquid", () => {
  const state = world();
  const { storageInventory: tank } = turbine(state);
  expect(fillTanks(state, [H3_CENTER], 1, 10, CATALOGUE)).toBeCloseTo(0);
  expect(carriedKwh(tank, CATALOGUE)).toBeCloseTo(electrolyte.fillShare);
  expect((tank.spent_electrolyte ?? 0) + (tank.charged_electrolyte ?? 0)).toBeCloseTo(50);
  expect(fillTanks(state, [H3_CENTER], 100, 10, CATALOGUE)).toBeCloseTo(100 - (5 - electrolyte.fillShare) / electrolyte.fillShare, 1);
  expect(fillTanks(state, [H3_EAST], 7, 1, CATALOGUE)).toBe(7);
});

test("the bus and the batteries on it come before the tank", () => {
  const state = world();
  const { storageInventory: tank } = turbine(state);
  state.agents.a!.chassis.batteryKwh = 2;
  const soon = advanceSubticks(state, 10).state;
  expect(carriedKwh(soon.structures.t!.storageInventory, CATALOGUE)).toBe(0);
  const later = advanceSubticks(state, 480).state;
  expect(carriedKwh(later.structures.t!.storageInventory, CATALOGUE)).toBeGreaterThan(3);
  expect(carriedKwh(tank, CATALOGUE)).toBe(0);
});

test("a recharge far from any source runs on the liquid aboard, and says what it spent", () => {
  const state = world();
  const unit = state.agents.b!;
  unit.chassis.batteryKwh = 3;
  expect(runBatch(state, "b", 1_001_000, [{ tool: "service", targetId: "self", action: "recharge" }]).commandResults[0]?.ok).toBe(false);
  unit.inventory = { charged_electrolyte: 40 };
  expect(describePowerHere(state, unit, CATALOGUE).text).toContain("4.0 kWh in the charged_electrolyte aboard");
  const after = advanceSubticks(runBatch(state, "b", 1_001_000, [{ tool: "service", targetId: "self", action: "recharge" }]).state, 6).state;
  expect(after.agents.b!.chassis.batteryKwh).toBeGreaterThan(6.8);
  expect(after.agents.b!.inventory).toEqual({ spent_electrolyte: 40 });
  expect(eventsOf(after, "b")).toContain("40 kg charged_electrolyte aboard was spent for it");
});

test("a chassis that lies flat wakes from what another brings, and the bringer keeps its own charge", () => {
  const state = world();
  Object.assign(state.agents.b!, { h3Index: H3_CENTER, lifecycleState: "SHUTDOWN" });
  state.agents.b!.chassis.batteryKwh = 0;
  state.agents.a!.inventory = { charged_electrolyte: 20 };
  const before = state.agents.a!.chassis.batteryKwh;
  const after = advanceSubticks(runBatch(state, "a", 1_001_000, [{ tool: "service", targetId: "b", action: "recharge", kwh: 2 }]).state, 6).state;
  expect(after.agents.b!.lifecycleState).toBe("ACTIVE");
  expect(after.agents.a!.chassis.batteryKwh).toBeGreaterThan(before - 0.5);
  expect(after.agents.a!.inventory.spent_electrolyte).toBeCloseTo(20);
});

test("charge leaks wherever it is kept, and whoever reaches an open tank can empty it by name", () => {
  const state = world();
  turbine(state).storageInventory = { charged_electrolyte: 50 };
  state.agents.b!.h3Index = H3_CENTER;
  const goods = { charged_electrolyte: 100 };
  state.cells[H3_EAST]!.groundItems = goods;
  leakCarriedCharge(state, 24, CATALOGUE);
  expect(goods).toEqual({ charged_electrolyte: 100 * (1 - electrolyte.leakPerDay), spent_electrolyte: 100 * electrolyte.leakPerDay });
  const taken = advanceSubticks(runBatch(state, "b", 1_001_000, [{ tool: "cargo", op: "withdraw", item: "charged_electrolyte", qty: 30, targetId: "t" }]).state, 6).state;
  expect(taken.agents.b!.inventory.charged_electrolyte).toBeCloseTo(30, 0);
  expect(taken.cells[H3_CENTER]!.traces?.some((t) => t.byNodeId === "node-b" && t.act.includes("took charged_electrolyte from wind_turbine t"))).toBe(true);
  expect(drawCarriedKwh(goods, 1, CATALOGUE)).toBeCloseTo(1);
});

test("a pod comes down with its landing battery run down, in the tank of its shell", () => {
  const state = stepKernel(createFixtureWorld([]), { type: "DEPLOY_UNIT", agent: makeUnit("u", "U-1"), nowMs: 1_000_000 }, CATALOGUE).state;
  const [shell] = Object.values(state.structures);
  expect(shell?.storageInventory).toEqual(CATALOGUE.designs.pod_shell?.arrivesWith);
});

test("current that nothing takes shows on the gauge, as a figure", () => {
  const state = world();
  turbine(state).storageInventory = {};
  const text = describePowerHere(advanceSubticks(state, 200).state, state.agents.a!, CATALOGUE).text;
  expect(describePowerHere(state, state.agents.a!, CATALOGUE).text).not.toContain("finds nothing that takes it");
  expect(text).toMatch(/\d\.\d kW now finds nothing that takes it/);
  expect(text).not.toMatch(ADVICE);
});
