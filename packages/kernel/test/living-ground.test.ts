/** Seeds lie far apart, living cover takes the acid out of fog, and collectors on one cell share one sun (D-73, D-74). */

import { expect, test } from "vitest";
import { fogAcidAt, stepKernel, type HexCell, type SeedId, type ToolCallInput, type WorldState } from "../src/index";
import { CATALOGUE, H3_CENTER, H3_WEST, advanceSubticks, createFixtureWorld, makeCell, makeOperationalStructure, makeUnit, runBatch } from "./fixtures";

const HOUR = 20;
const KM_LON = 87.87;

function quiet(world: WorldState): WorldState {
  world.nextFogAtByRegion = { [world.cells[H3_CENTER]!.regionH3]: 999_999 };
  for (const unit of Object.values(world.agents)) delete unit.spawnShieldUntilEpochMin;
  return world;
}

/** A bank going east that covers everything here for good. */
function fogEast(world: WorldState): void {
  world.acidFogs.push({ fogId: "f", lat: 37.8, lon: -0.4, radiusKm: 30, depthM: 30, towardDeg: 90, kmPerHour: 0, endsAtEpochMin: 99_999, warnedUnitIds: [] });
}

function belt(world: WorldState, kmEast: number, flora: readonly SeedId[] = ["seed_moss"], biomass = 1): HexCell {
  const cell = makeCell(`belt_${String(kmEast)}`, { lon: -0.4 + kmEast / KM_LON, revivalMetrics: { soilHealth: 0.8, biomass, airPurity: 0.7 }, flora });
  world.cells[cell.h3Index] = cell;
  return cell;
}

const acid = (world: WorldState): number => fogAcidAt(world, world.cells[H3_CENTER], CATALOGUE);

test("cover shields what lies behind it, more with depth and with mixed kinds, and nothing in front of it", () => {
  const shielded = (places: readonly number[], flora?: readonly SeedId[], biomass?: number): number => {
    const world = quiet(createFixtureWorld([makeUnit("u", "U-1")]));
    fogEast(world);
    for (const km of places) belt(world, km, flora, biomass);
    return acid(world);
  };
  expect(shielded([])).toBe(1);
  expect(shielded([3])).toBe(1);
  expect(shielded([-3])).toBeCloseTo(Math.exp(-CATALOGUE.ground.filterPerKm * 2.56), 2);
  expect(shielded([-3, -6])).toBeCloseTo(shielded([-3]) ** 2, 2);
  expect(shielded([-3], ["seed_moss", "seed_reed", "seed_shrub"])).toBeLessThan(shielded([-3]));
  expect(shielded([-3], ["seed_moss"], 0.3)).toBeGreaterThan(shielded([-3]));
});

test("a hull behind a belt loses less, and the first rows of the belt pay for it", () => {
  const run = (places: readonly number[]): WorldState => {
    const world = quiet(createFixtureWorld([makeUnit("u", "U-1")]));
    fogEast(world);
    for (const km of places) belt(world, km);
    return advanceSubticks(world, 3 * HOUR).state;
  };
  const hull = (world: WorldState): number => world.agents.u!.chassis.hullPct;
  const after = run([-3, -6]);
  expect(hull(after)).toBeGreaterThan(hull(run([])) + 10);
  const left = (km: number): number => after.cells[`belt_${String(km)}`]!.revivalMetrics.biomass;
  expect(left(-6)).toBeLessThan(left(-3));
  expect(left(-3)).toBeLessThan(1);
});

test("cover burnt to the last shoot is gone, and only new seed brings it back", () => {
  const world = quiet(createFixtureWorld([makeUnit("u", "U-1")]));
  fogEast(world);
  belt(world, -3, ["seed_moss"], 0.05);
  const cell = advanceSubticks(world, 2 * HOUR).state.cells["belt_-3"]!;
  expect(cell.revivalMetrics.biomass).toBe(0);
  expect(cell.flora).toBeUndefined();
});

const order = (world: WorldState, call: ToolCallInput) => runBatch(world, "u", 1_001_000, [call]);

test("a capsule is lifted out of a vault without waking the others, until none is left", () => {
  const world = quiet(createFixtureWorld([makeUnit("u", "U-1")]));
  Object.assign(world.cells[H3_CENTER]!, { resources: {}, poi: { type: "bio_vault", intactCryoCore: true, bioSamplesRemaining: 2, seedKind: "seed_reed" } });
  const once = advanceSubticks(order(world, { tool: "scavenge" }).state, HOUR).state;
  expect(once.agents.u!.inventory.seed_reed).toBe(1);
  expect(once.cells[H3_CENTER]!.poi).toMatchObject({ intactCryoCore: true, bioSamplesRemaining: 1 });
  const twice = advanceSubticks(order(once, { tool: "scavenge" }).state, HOUR).state;
  expect(twice.agents.u!.inventory.seed_reed).toBe(2);
  expect(order(twice, { tool: "scavenge" }).commandResults[0]?.fault?.message).toContain("nothing left to salvage");
});

test("a bed sows each kind that lies with it once, and living ground gives water again", () => {
  const world = quiet(createFixtureWorld([makeUnit("u", "U-1", H3_WEST)]));
  const cell = world.cells[H3_CENTER]!;
  Object.assign(cell, { resources: {}, groundItems: { fresh_water: 900, seed_moss: 2, seed_grass: 1 }, revivalMetrics: { soilHealth: 0.7, biomass: 0, airPurity: 0.6 } });
  makeOperationalStructure(world, { structureId: "bed", template: "seed_bed", ownerAgentId: "u", ownerNodeId: "node-u", h3Index: H3_CENTER });
  makeOperationalStructure(world, { structureId: "bat", template: "battery_bank", ownerAgentId: "u", ownerNodeId: "node-u", h3Index: H3_CENTER, storedKwh: 80 });
  const sown = advanceSubticks(world, HOUR).state.cells[H3_CENTER]!;
  expect(sown.flora).toEqual(["seed_moss", "seed_grass"]);
  expect(sown.groundItems.seed_moss).toBe(1);
  const grown = advanceSubticks(world, 24 * HOUR).state.cells[H3_CENTER]!;
  expect(grown.isGreenHex).toBe(true);
  expect(grown.resources.fresh_water ?? 0).toBeGreaterThan(0);
}, 30_000);

test("the second pad on a cell adds less than the first, whoever built it", () => {
  const total = (template: string, owners: readonly string[]): number => {
    const world = quiet(createFixtureWorld([makeUnit("u", "U-1")]));
    world.cells[H3_CENTER]!.groundItems = { carbon_slag: 900 };
    owners.forEach((o, i) => makeOperationalStructure(world, { structureId: `p${String(i)}`, template, ownerAgentId: o, ownerNodeId: `node-${o}`, h3Index: H3_CENTER }));
    const after = stepKernel(world, { type: "SUBTICK", nowMs: 1_015_000 }, CATALOGUE).state;
    return Object.values(after.structures).reduce((sum, s) => sum + (s.outputKw ?? 0), 0);
  };
  expect(total("wind_turbine", ["u", "v"]) / total("wind_turbine", ["u"])).toBeCloseTo(2 / (1 + CATALOGUE.power.crowding), 1);
  expect(total("slag_burner", ["u", "v"]) / total("slag_burner", ["u"])).toBeCloseTo(2, 1);
});
