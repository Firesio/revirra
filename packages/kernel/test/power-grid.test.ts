/** Grids of masts (D-83): how far current reaches and what it is good for there. */

import { expect, test } from "vitest";
import { cellsOnBus, computeOperationalTerritory, describeGrid, wiresOf, type HexCell, type StructureInstance, type WorldState } from "../src/index";
import { CATALOGUE, advanceSubticks, createFixtureWorld, makeCell, makeOperationalStructure, makeUnit, runBatch } from "./fixtures";

const HOUR = 20;
/** One step on the comb, as far as real cells are apart. */
const STEP_KM = 2.4;
const KM_LON = 87.87;
const at = (i: number): string => `row_${String(i)}`;

/** Ten cells in a row from west to east. */
function world(standsAt = 0): WorldState {
  const state = createFixtureWorld([makeUnit("own", "OWN-1", at(standsAt), "EXTRACTOR", "node-a"), makeUnit("str", "STR-1", at(9), "HAULER", "node-b")]);
  const row = Array.from({ length: 10 }, (_, i): HexCell => makeCell(at(i), { lon: -0.4 + (i * STEP_KM) / KM_LON, neighbors: [i - 1, i + 1].filter((n) => n >= 0 && n < 10).map(at) }));
  state.cells = Object.fromEntries(row.map((c) => [c.h3Index, c]));
  state.nextFogAtByRegion = { [row[0]!.regionH3]: 999_999 };
  return state;
}

function raise(state: WorldState, structureId: string, template: string, i: number, more: Partial<StructureInstance> = {}): StructureInstance {
  return makeOperationalStructure(state, { structureId, template, ownerAgentId: "own", ownerNodeId: "node-a", h3Index: at(i), ...more });
}

const strangers = { ownerAgentId: "str", ownerNodeId: "node-b" };
const bus = (state: WorldState, i: number): string[] => [...cellsOnBus(state, at(i), CATALOGUE)].sort();
const row = (...cells: number[]): string[] => cells.map(at);

test("a mast feeds its cell and those beside it, and hangs on masts within its span only", () => {
  const state = world();
  raise(state, "m1", "power_line", 1);
  expect(bus(state, 0)).toEqual(row(0, 1, 2));
  expect(bus(state, 3)).toEqual(row(3));
  raise(state, "m2", "power_line", 4);
  expect(bus(state, 0)).toEqual(row(0, 1, 2, 3, 4, 5));
  raise(state, "m3", "power_line", 8);
  expect(bus(state, 0)).toHaveLength(6);
  expect(wiresOf(state, CATALOGUE).map(({ from, to }) => [from.structureId, to.structureId])).toEqual([["m1", "m2"]]);
});

test("a mast that falls darkens all that hung behind it", () => {
  const state = world();
  for (const i of [1, 4, 7]) raise(state, `m${String(i)}`, "power_line", i);
  expect(bus(state, 0)).toHaveLength(9);
  state.structures.m4!.status = "FAULTED";
  expect(bus(state, 0)).toEqual(row(0, 1, 2));
  expect(bus(state, 7)).toEqual(row(6, 7, 8));
});

test("grids of two owners are one until one is locked, and a locked source is not tapped from the next cell", () => {
  const state = world();
  raise(state, "m1", "power_line", 1);
  const theirs = raise(state, "m2", "power_line", 4, strangers);
  expect(bus(state, 0)).toHaveLength(6);
  theirs.locked = true;
  expect(bus(state, 0)).toEqual(row(0, 1, 2));
  theirs.allowedNodes = ["node-a"];
  expect(bus(state, 0)).toHaveLength(6);
  raise(state, "pad", "solar_pad", 0, { ...strangers, locked: true });
  expect(bus(state, 1)).not.toContain(at(0));
});

test("wires hold no more charge than one cell does", () => {
  const state = world();
  raise(state, "pad", "geothermal_tap", 1);
  state.cells[at(1)]!.geothermalIndex = 0.9;
  for (const i of [1, 4, 7]) raise(state, `m${String(i)}`, "power_line", i);
  state.agents.own!.h3Index = at(9);
  const held = Object.values(advanceSubticks(state, 6 * HOUR).state.cells).reduce((sum, c) => sum + c.busBufferKwh, 0);
  expect(held).toBeGreaterThan(5);
  expect(held).toBeLessThanOrEqual(12 + 1e-9);
});

test("work far from the source runs on the wire where the node is at home, and on the battery elsewhere", () => {
  const spent = (setUp: (state: WorldState) => void): number => {
    const state = world(5);
    raise(state, "bank", "battery_bank", 1, { storedKwh: 60 });
    raise(state, "tap", "geothermal_tap", 1);
    raise(state, "m1", "power_line", 1);
    setUp(state);
    const before = state.agents.own!.chassis.batteryKwh;
    const done = advanceSubticks(runBatch(state, "own", 1_001_000, [{ tool: "extract", material: "scrap_steel", targetKg: 100 }]).state, 2 * HOUR).state;
    expect(done.agents.own!.inventory.scrap_steel ?? 0).toBeGreaterThan(90);
    return before - done.agents.own!.chassis.batteryKwh;
  };
  const offGrid = spent(() => undefined);
  const onGrid = spent((state) => { raise(state, "m4", "power_line", 4); });
  expect(offGrid).toBeGreaterThan(1);
  // Only what the chassis itself burns to stay awake is left.
  expect(onGrid).toBeLessThan(0.2);
  // Current that only others feed is never taken without an order: that would leave no name.
  const strangersGrid = spent((state) => { raise(state, "m4", "power_line", 4); for (const id of ["bank", "tap", "m1", "m4"]) Object.assign(state.structures[id]!, strangers); });
  expect(strangersGrid).toBeCloseTo(offGrid, 6);
});

test("soil is worked and seed is raised far from the source", () => {
  const soilAfter = (hasGrid: boolean): number => {
    const state = world();
    raise(state, "tap", "geothermal_tap", 1);
    state.cells[at(5)]!.groundItems = { neutralizer_chem: 200, fresh_water: 200 };
    raise(state, "n", "soil_neutralizer", 5);
    raise(state, "m1", "power_line", 1);
    if (hasGrid) raise(state, "m4", "power_line", 4);
    return advanceSubticks(state, 5 * HOUR).state.cells[at(5)]!.revivalMetrics.soilHealth;
  };
  expect(soilAfter(true) - soilAfter(false)).toBeGreaterThan(0.3);
});

test("wires carry current and make no ground anybody's (D-88)", () => {
  const state = world();
  for (const i of [1, 4]) raise(state, `m${String(i)}`, "power_line", i);
  raise(state, "tap", "geothermal_tap", 1);
  expect(computeOperationalTerritory(state, CATALOGUE)).toEqual({});
});

test("the gauge says how far a grid reaches, what wears out and who else is on it, and advises nothing", () => {
  const state = world(2);
  expect(describeGrid(state, state.agents.own!, CATALOGUE).text).toContain("current ends at the cell of its source");
  raise(state, "pad", "solar_pad", 1);
  raise(state, "m1", "power_line", 1);
  raise(state, "m4", "power_line", 4, { integrityPct: 61 });
  raise(state, "dig", "auto_digger", 5, strangers);
  const here = describeGrid(state, state.agents.own!, CATALOGUE);
  expect(here.text).toContain("this cell is on it");
  expect(here.text).toContain("2 power_line feed 6 cells");
  expect(here.text).toContain("m4 at 61%");
  expect(here.text).toContain("NODE:node-b has auto_digger on it");
  state.agents.own!.h3Index = at(8);
  expect(describeGrid(state, state.agents.own!, CATALOGUE).text).toContain("this cell is off it, its nearest is h3:row_5 (7.2 km W)");
  expect(here.text).not.toMatch(/should|better|repair|consider/);
});
