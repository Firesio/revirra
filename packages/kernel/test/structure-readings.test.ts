/** What a structure can be read for from outside, and the ground it works on. */

import { expect, test } from "vitest";
import { readStructure, reachesOf, type ReadingKind, type StructureInstance, type WorldState } from "../src/index";
import { CATALOGUE, H3_CENTER, advanceSubticks, createFixtureWorld, makeOperationalStructure, makeUnit } from "./fixtures";

const world = (): WorldState => createFixtureWorld([makeUnit("a", "A-1", H3_CENTER, "BUILDER", "node-a")]);
const raise = (state: WorldState, template: string, more: Partial<StructureInstance> = {}): StructureInstance =>
  makeOperationalStructure(state, { structureId: template, template, ownerAgentId: "a", ownerNodeId: "node-a", h3Index: H3_CENTER, ...more });
const kinds = (state: WorldState, s: StructureInstance): ReadingKind[] => readStructure(state, s, CATALOGUE).map((r) => r.kind);

test("every design but the pad has gauges of its own, and nothing that is still being built has any", () => {
  const state = world();
  const seen = Object.keys(CATALOGUE.designs).filter((id) => id !== "landing_pad").map((id) => kinds(state, raise(state, id)).join());
  expect(seen.every((list) => list.length > 0)).toBe(true);
  // A pod shell is a small solar array, so those two read alike.
  expect(new Set(seen).size).toBe(seen.length - 1);
  const site = raise(state, "wind_turbine", { structureId: "site", status: "IN_PROGRESS" });
  expect(readStructure(state, site, CATALOGUE)).toEqual([]);
  expect(reachesOf(state, site, CATALOGUE)).toEqual([]);
});

test("gauges say what is there: charge in the bank, soil against what seeds need, who is inside", () => {
  const state = world();
  expect(readStructure(state, raise(state, "battery_bank", { storedKwh: 20 }), CATALOGUE)).toEqual([{ kind: "charge_kwh", amount: 20, most: 80 }]);
  const cell = state.cells[H3_CENTER]!;
  expect(readStructure(state, raise(state, "seed_bed"), CATALOGUE)).toContainEqual({ kind: "soil_needed", amount: cell.revivalMetrics.soilHealth, most: 0.5 });
  const bay = raise(state, "shelter_repair_bay");
  expect(readStructure(state, bay, CATALOGUE)).toEqual([{ kind: "places", amount: 0, most: 2 }]);
  state.agents.a!.shelteredIn = bay.structureId;
  expect(readStructure(state, bay, CATALOGUE)).toEqual([{ kind: "places", amount: 1, most: 2 }]);
});

test("each kind of work reaches its own ground: a cell, a grid, a field, a circle", () => {
  const state = world();
  const reach = (s: StructureInstance) => reachesOf(state, s, CATALOGUE);
  const { neighbors } = state.cells[H3_CENTER]!;
  expect(reach(raise(state, "wind_turbine"))).toEqual([{ kind: "power", cells: [H3_CENTER] }]);
  raise(state, "power_line");
  expect(reach(state.structures["wind_turbine"]!)[0]?.cells.length).toBeGreaterThan(1);
  expect(reach(raise(state, "soil_neutralizer"))).toEqual([{ kind: "soil", cells: [H3_CENTER] }]);
  expect(reach(raise(state, "soil_neutralizer", { structureId: "refit", tier: 2 }))[0]?.cells.length).toBeGreaterThan(1);
  const [field] = reach(raise(state, "filter_tower", { fieldStrength: 1 }));
  expect(field?.kind).toBe("field");
  expect([H3_CENTER, ...neighbors]).toEqual(expect.arrayContaining([...(field?.cells ?? [])]));
  expect(reach(raise(state, "sensor_mast"))).toEqual([{ kind: "warning", cells: [], radiusKm: expect.closeTo(10.8) }]);
  expect(reach(raise(state, "radio_relay"))).toEqual([]);
  expect(reach(raise(state, "radio_relay", { structureId: "on-air", isOnAir: true }))[0]).toMatchObject({ kind: "radio", cells: [] });
  expect(reach(raise(state, "storage_depot"))).toEqual([]);
});

test("a burner smokes downwind only while it burns", () => {
  const state = world();
  const burner = raise(state, "slag_burner");
  expect(reachesOf(state, burner, CATALOGUE).map((r) => r.kind)).toEqual(["power"]);
  burner.activeBurnFuel = "carbon_slag";
  const smoke = reachesOf(state, burner, CATALOGUE).find((r) => r.kind === "smoke");
  expect(smoke?.cells.length).toBeGreaterThan(0);
  expect(smoke?.cells).not.toContain(H3_CENTER);
});

test("what the condenser is read for is what it makes", () => {
  const state = world();
  const condenser = raise(state, "water_condenser"); raise(state, "geothermal_tap");
  const perHour = readStructure(state, condenser, CATALOGUE).find((r) => r.kind === "water_kg_h")?.amount ?? 0;
  const later = advanceSubticks(state, 1).state;
  const hours = (later.clock.epochMin - state.clock.epochMin) / 60;
  expect(later.structures["water_condenser"]?.storageInventory.fresh_water).toBeCloseTo(perHour * hours, 1);
});
