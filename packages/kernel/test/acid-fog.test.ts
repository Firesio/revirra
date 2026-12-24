/** Acid fog (D-70): it moves, it spares nobody, it can be seen coming, and a shelter has only so many places. */

import { expect, test } from "vitest";
import { describeFog, fogAcidAt, fogOver, stepKernel, type AcidFog, type ToolCallInput, type WorldState } from "../src/index";
import { fogPassage } from "../src/helpers/acid-fog";
import { CATALOGUE, H3_CENTER, H3_WEST, advanceSubticks, createFixtureWorld, makeCell, makeOperationalStructure, makeUnit, runBatch } from "./fixtures";

const HOUR = 20;
const { fog: LAW } = CATALOGUE;

/** A bank whose middle is `kmWest` west of the fixture's centre, going east. */
function bank(world: WorldState, kmWest: number, overrides: Partial<AcidFog> = {}): AcidFog {
  const fog: AcidFog = { fogId: "fog_1", lat: 37.8, lon: -0.4 - kmWest / 87.87, radiusKm: 3, depthM: 30, towardDeg: 90, kmPerHour: 2, endsAtEpochMin: 99_999, warnedUnitIds: [], ...overrides };
  world.acidFogs.push(fog);
  return fog;
}

/** A bank that stays where it is, so that every hour in it is the same. */
const standing = (world: WorldState): AcidFog => bank(world, 0, { kmPerHour: 0, radiusKm: 8 });

/** Nobody is under the shield of a fresh landing and no other bank rises. */
function quietWorld(units: Parameters<typeof createFixtureWorld>[0]): WorldState {
  const world = createFixtureWorld(units);
  world.nextFogAtByRegion = { [world.cells[H3_CENTER]!.regionH3]: 999_999 };
  for (const unit of units) delete world.agents[unit.agentId]!.spawnShieldUntilEpochMin;
  return world;
}

const lost = (world: WorldState, id: string): number => 100 - world.agents[id]!.chassis.hullPct;
const heard = (world: WorldState, id: string): string => world.agents[id]!.pendingEvents.map((e) => e.summary).join("\n");
const fault = (world: WorldState, id: string, call: ToolCallInput): string => runBatch(world, id, 1_001_000, [call]).commandResults[0]?.fault?.message ?? "accepted";

test("a bank keeps its course: it arrives and clears when it was foretold", () => {
  const world = quietWorld([makeUnit("u", "U-1")]);
  const at = world.cells[H3_CENTER]!;
  const foretold = fogPassage(world, bank(world, 7), at);
  expect(foretold?.inHours).toBeCloseTo(2, 1);
  expect(foretold?.lastsHours).toBeCloseTo(3, 1);
  expect(fogOver(advanceSubticks(world, 1.8 * HOUR).state, at)).toBeUndefined();
  expect(fogOver(advanceSubticks(world, 2.2 * HOUR).state, at)).toBeDefined();
  expect(fogOver(advanceSubticks(world, 4.8 * HOUR).state, at)).toBeDefined();
  expect(fogOver(advanceSubticks(world, 5.2 * HOUR).state, at)).toBeUndefined();
});

test("banks rise only near worked ground, again and again, and the same way from the same seed", () => {
  const run = (seed: number): string[] => {
    let state = createFixtureWorld([makeUnit("u", "U-1")], [], seed);
    const seen = new Set<string>();
    for (let i = 1; i <= 4 * 24 * HOUR; i += 1) {
      state = stepKernel(state, { type: "SUBTICK", nowMs: 1_000_000 + i * 15_000 }, CATALOGUE).state;
      state.agents.u!.chassis.hullPct = 100;
      for (const f of state.acidFogs) seen.add(`${f.fogId} ${f.lat.toFixed(3)}`);
    }
    return [...seen];
  };
  const first = run(5);
  expect(new Set(first.map((s) => s.split(" ")[0])).size).toBeGreaterThan(2);
  expect(run(5)).toEqual(first);
  expect(advanceSubticks(createFixtureWorld([]), 24 * HOUR).state.acidFogs).toEqual([]);
}, 60_000);

test("fog eats every hull, whoever's it is: a sealed one slower, one in a shelter least, and at nothing it is lost", () => {
  const world = quietWorld([makeUnit("open", "OPEN-1"), makeUnit("shut", "SHUT-1", H3_WEST), makeUnit("in", "IN-1", H3_CENTER, "BUILDER", "node-b")]);
  standing(world);
  makeOperationalStructure(world, { structureId: "str_s", template: "shelter_repair_bay", ownerAgentId: "x", ownerNodeId: "node-x", h3Index: H3_CENTER });
  world.agents.in!.shelteredIn = "str_s";
  world.structures.str_s!.locked = true;
  world.agents.shut!.lifecycleState = "SEALED_STANDBY";
  const after = advanceSubticks(world, HOUR).state;
  expect(lost(after, "open")).toBeGreaterThan(LAW.hullPctPerHour);
  expect(lost(after, "shut") / lost(after, "open")).toBeCloseTo(LAW.sealedFactor, 1);
  expect(lost(after, "shut")).toBeGreaterThan(3);
  expect(lost(after, "in")).toBeLessThan(lost(after, "shut") + 1);
  expect(advanceSubticks(world, 10 * HOUR).state.agents.open?.lifecycleState ?? "DESTROYED").toBe("DESTROYED");
}, 30_000);

test("a shelter has two places, one more with each mark, and they go to whoever came first, not to its owner", () => {
  const units = ["a", "b", "c", "own"].map((id) => makeUnit(id, `${id}-1`, H3_CENTER, "BUILDER", `node-${id}`));
  const housed = (tier: 1 | 2): string[] => {
    const world = quietWorld(units);
    makeOperationalStructure(world, { structureId: "str_s", template: "shelter_repair_bay", ownerAgentId: "own", ownerNodeId: "node-own", h3Index: H3_CENTER, tier });
    return Object.values(advanceSubticks(world, 2).state.agents).filter((a) => a.shelteredIn === "str_s").map((a) => a.agentId);
  };
  expect(housed(1)).toEqual(["a", "b"]);
  expect(housed(2)).toEqual(["a", "b", "c"]);
});

test("instruments foretell a bank hours ahead; bare eyes see it only when it is close", () => {
  const world = quietWorld([makeUnit("sur", "SUR-1", H3_CENTER, "SURVEYOR"), makeUnit("bld", "BLD-1")]);
  bank(world, 9);
  const early = advanceSubticks(world, 1).state;
  expect(heard(early, "sur")).toContain("acid fog reaches h3:");
  expect(heard(early, "bld")).toBe("");
  const near = advanceSubticks(world, 2 * HOUR).state;
  expect(heard(near, "bld")).toContain("acid fog in sight");
  expect(heard(near, "bld")).not.toContain("reaches");
});

test("wind and sun stop in fog, a burner does not", () => {
  const output = (template: string, inFog: boolean): number => {
    const world = quietWorld([makeUnit("u", "U-1")]);
    if (inFog) standing(world);
    world.cells[H3_CENTER]!.groundItems = { carbon_slag: 500 };
    makeOperationalStructure(world, { structureId: "p", template, ownerAgentId: "u", ownerNodeId: "node-u", h3Index: H3_CENTER });
    return advanceSubticks(world, HOUR).state.structures.p!.outputKw ?? 0;
  };
  for (const template of ["solar_pad", "wind_turbine"]) {
    expect(output(template, false), template).toBeGreaterThan(0);
    expect(output(template, true), template).toBe(0);
  }
  expect(output("slag_burner", true)).toBeGreaterThan(0);
}, 30_000);

test("the film left by fog goes on eating until water takes it off", () => {
  const world = quietWorld([makeUnit("u", "U-1"), makeUnit("clean", "CLEAN-1")]);
  world.cells[H3_CENTER]!.groundItems = {};
  world.agents.u!.acidFilm = 1;
  const wash = { tool: "service", targetId: "self", action: "wash" } as const;
  expect(fault(world, "clean", wash)).toContain("no acid film");
  expect(fault(world, "u", wash)).toContain("takes fresh_water");
  const later = advanceSubticks(world, HOUR).state;
  expect(lost(later, "u") - lost(later, "clean")).toBeCloseTo(LAW.filmHullPctPerHour, 5);

  world.agents.u!.inventory = { fresh_water: LAW.washWaterKg + 3 };
  const washed = advanceSubticks(runBatch(world, "u", 1_001_000, [wash]).state, HOUR).state;
  expect(washed.agents.u!.acidFilm).toBeUndefined();
  expect(washed.agents.u!.inventory.fresh_water).toBeCloseTo(3, 5);
});

test("goods in the open dissolve, rock and what a roof covers do not", () => {
  const world = quietWorld([makeUnit("u", "U-1", H3_WEST)]);
  standing(world);
  world.cells[H3_CENTER]!.groundItems = { copper: 100, aggregate: 100 };
  makeOperationalStructure(world, { structureId: "d", template: "storage_depot", ownerAgentId: "u", ownerNodeId: "node-u", h3Index: H3_CENTER, storageInventory: { copper: 100 } });
  const after = advanceSubticks(world, 2 * HOUR).state;
  expect(after.cells[H3_CENTER]!.groundItems.copper).toBeCloseTo(100 * (1 - LAW.openGoodsLossPerHour) ** 2, 1);
  expect(after.cells[H3_CENTER]!.groundItems.aggregate).toBe(100);
  expect(after.structures.d!.storageInventory.copper).toBe(100);
});

test("pods pass through fog only where a landing pad stands", () => {
  const world = quietWorld([makeUnit("u", "U-1", H3_CENTER)]);
  const far = "87658c4a9ffffff";
  world.cells[far] = makeCell(far, { lat: 16.05, lon: 108.13, regionH3: "83658cfffffffff" });
  const lift = { tool: "lift", targetH3: far } as const;
  expect(fault(world, "u", lift)).toBe("accepted");
  standing(world);
  expect(fault(world, "u", lift)).toContain("landing_pad");
  makeOperationalStructure(world, { structureId: "pad", template: "landing_pad", ownerAgentId: "x", ownerNodeId: "node-x", h3Index: H3_CENTER });
  expect(fault(world, "u", lift)).toBe("accepted");
});

test("the next bank waits until the last has left the ground it was over", () => {
  let state = createFixtureWorld([makeUnit("u", "U-1")], [], 3);
  let most = 0;
  for (let i = 1; i <= 5 * 24 * HOUR; i += 1) {
    state = stepKernel(state, { type: "SUBTICK", nowMs: 1_000_000 + i * 15_000 }, CATALOGUE).state;
    state.agents.u!.chassis.hullPct = 100;
    most = Math.max(most, state.acidFogs.length);
  }
  expect(most).toBe(1);
}, 60_000);

test("a burner without fire says what it waits for", () => {
  const world = quietWorld([makeUnit("u", "U-1")]);
  makeOperationalStructure(world, { structureId: "b", template: "slag_burner", ownerAgentId: "u", ownerNodeId: "node-u", h3Index: H3_CENTER });
  const read = (state: WorldState): string => runBatch(state, "u", 1_001_000, [{ tool: "inspect", targetId: "b" }]).commandResults[0]?.summary ?? "";
  world.cells[H3_CENTER]!.groundItems = {};
  expect(read(advanceSubticks(world, 2).state)).toMatch(/STOPPED: no carbon_slag.*still in the ground has to be dug first/);
  world.cells[H3_CENTER]!.groundItems = { carbon_slag: 200 };
  expect(read(advanceSubticks(world, 2).state)).toContain("burns up to 12 kg carbon_slag an hour");
});

test("fog lies on the low ground: thinner up a slope, and gone where the land stands above its top (D-84)", () => {
  const state = quietWorld([makeUnit("u", "U-1", H3_CENTER)]);
  standing(state);
  const cell = state.cells[H3_CENTER]!;
  const acidAt = (reliefM: number): number => fogAcidAt(state, { ...cell, reliefM }, CATALOGUE);
  expect([acidAt(-20), acidAt(0), acidAt(15), acidAt(30)]).toEqual([1, 1, 0.5, 0]);

  const after = (reliefM: number): { readonly wear: number; readonly hull: number; readonly text: string } => {
    const at = structuredClone(state);
    Object.assign(at.cells, { [H3_CENTER]: { ...cell, reliefM } });
    makeOperationalStructure(at, { structureId: "t", template: "wind_turbine", ownerAgentId: "u", ownerNodeId: "node-u", h3Index: H3_CENTER });
    const text = describeFog(at, at.acidFogs[0]!, at.agents.u!, CATALOGUE);
    const { state: later } = advanceSubticks(at, 4 * HOUR);
    return { wear: 100 - later.structures.t!.integrityPct, hull: lost(later, "u"), text };
  };
  const [low, high] = [after(0), after(40)];
  expect(low.text).toContain("overhead");
  expect(high.text).toContain("lies below this ground, which stands 40 m over the land around");
  expect(high.wear).toBeLessThan(low.wear / 5);
  expect(high.hull).toBeLessThan(low.hull / 10);
});
