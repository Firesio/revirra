/** Current drawn over a line (D-71, D-83) and machines that work alone (D-72): shared current, dug heaps, made parts, and nothing out of nothing. */

import { expect, test } from "vitest";
import { computeMaterialMassKg, type MaterialRecord, type StructureInstance, type WorldState } from "../src/index";
import { CATALOGUE, H3_CENTER, H3_WEST, advanceSubticks, createFixtureWorld, makeOperationalStructure, makeUnit, runBatch } from "./fixtures";

const HOUR = 20;

function world(): WorldState {
  const state = createFixtureWorld([makeUnit("own", "OWN-1", H3_WEST, "BUILDER", "node-a"), makeUnit("str", "STR-1", H3_CENTER, "HAULER", "node-b")]);
  state.nextFogAtByRegion = { [state.cells[H3_CENTER]!.regionH3]: 999_999 };
  return state;
}

function raise(state: WorldState, structureId: string, template: string, h3Index: string, overrides: Partial<StructureInstance> = {}): StructureInstance {
  return makeOperationalStructure(state, { structureId, template, ownerAgentId: "own", ownerNodeId: "node-a", h3Index, ...overrides });
}

const recharge = { tool: "service", targetId: "self", action: "recharge" } as const;

test("power drawn over a line leaves the far bus, and tells its owner who drew it", () => {
  const state = world();
  raise(state, "p", "solar_pad", H3_WEST);
  state.cells[H3_WEST]!.busBufferKwh = 9;
  state.agents.str!.chassis.batteryKwh = 4;
  expect(runBatch(state, "str", 1_001_000, [recharge]).commandResults[0]?.fault).toBeTruthy();

  raise(state, "l1", "power_line", H3_WEST);
  const done = advanceSubticks(runBatch(state, "str", 1_001_000, [recharge]).state, 4).state;
  const gained = done.agents.str!.chassis.batteryKwh - 4;
  expect(gained).toBeGreaterThan(1);
  expect(done.cells[H3_WEST]!.busBufferKwh + done.cells[H3_CENTER]!.busBufferKwh + gained).toBeLessThan(9.5);
  expect((done.cells[H3_CENTER]!.traces ?? []).map((t) => t.act)).toContain("drew current from solar_pad p");
  expect(done.agents.own!.pendingEvents.map((e) => e.type)).toContain("POWER_DRAWN");
});

test("a digger moves the deposit into an open heap, what it was told to dig, and only on power", () => {
  const dig = (powered: boolean, digs?: "copper"): WorldState => {
    const state = world();
    state.cells[H3_CENTER]!.groundItems = {};
    raise(state, "d", "auto_digger", H3_CENTER, digs ? { digs } : {});
    if (powered) raise(state, "b", "battery_bank", H3_CENTER, { storedKwh: 60 });
    return advanceSubticks(state, 2 * HOUR).state;
  };
  expect(dig(false).cells[H3_CENTER]!.groundItems).toEqual({});
  const cell = dig(true).cells[H3_CENTER]!;
  // 25 kg an hour from fresh ground, and a little less with every load taken before (D-73).
  expect(cell.groundItems.scrap_steel).toBeGreaterThan(44);
  expect(cell.groundItems.scrap_steel).toBeLessThan(50);
  expect((cell.resources.scrap_steel ?? 0) + (cell.groundItems.scrap_steel ?? 0)).toBeCloseTo(500, 6);
  expect(dig(true, "copper").cells[H3_CENTER]!.groundItems.copper).toBeGreaterThan(30);
  expect(dig(true).structures.b!.storedKwh).toBeCloseTo(60 - 2 * 1.2, 1);
});

test("a workshop turns copper and silicon into one part and offcuts of the same weight", () => {
  const state = world();
  const stock: MaterialRecord = { copper: 15, silicon_waste: 20 };
  state.cells[H3_CENTER]!.groundItems = { ...stock };
  raise(state, "w", "parts_workshop", H3_CENTER);
  raise(state, "b", "battery_bank", H3_CENTER, { storedKwh: 60 });
  const early = advanceSubticks(state, 4 * HOUR).state;
  expect(early.cells[H3_CENTER]!.groundItems).toEqual(stock);
  const done = advanceSubticks(state, 6 * HOUR).state;
  expect(done.structures.w!.storageInventory).toEqual({ precision_parts: 1 });
  const left = done.cells[H3_CENTER]!.groundItems;
  expect(left).toMatchObject({ copper: 5, silicon_waste: 6 });
  expect(computeMaterialMassKg(left, CATALOGUE) + computeMaterialMassKg({ precision_parts: 1 }, CATALOGUE)).toBeCloseTo(computeMaterialMassKg(stock, CATALOGUE), 6);
});

test("only a digger takes the setting dig, and only a real material", () => {
  const state = world();
  raise(state, "d", "auto_digger", H3_WEST);
  raise(state, "p", "solar_pad", H3_WEST);
  const set = (structureId: string, value: string): boolean => runBatch(state, "own", 1_001_000, [{ tool: "configure", structureId, settings: { dig: value } }]).commandResults[0]?.fault === undefined;
  expect([set("d", "copper"), set("d", "gold"), set("p", "copper")]).toEqual([true, false, false]);
});
