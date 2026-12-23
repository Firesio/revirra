/**
 * The three laws the world rests on (D-66): everything made fades, whoever reaches a thing can
 * act on it, and every act leaves a trace that names who did it. The world knows no owner here.
 */

import { expect, test } from "vitest";
import { stepKernel, type StructureInstance, type ToolCallInput, type WorldState } from "../src/index";
import { CATALOGUE, H3_CENTER, H3_EAST, H3_WEST, OVERHEAD, advanceSubticks, createFixtureWorld, makeOperationalStructure, makeUnit, runBatch } from "./fixtures";

const STEPS_PER_HOUR = 20;
const BILL = { scrap_steel: 90, aggregate: 80 };

function worldWithDepot(overrides: Partial<StructureInstance> = {}): WorldState {
  const world = createFixtureWorld([makeUnit("own", "OWNER-1", H3_WEST, "BUILDER", "node-a"), makeUnit("str", "STRANGER-1", H3_CENTER, "HAULER", "node-b")]);
  world.cells[H3_CENTER]!.groundItems = {};
  makeOperationalStructure(world, { structureId: "str_d", template: "storage_depot", ownerAgentId: "own", ownerNodeId: "node-a", h3Index: H3_CENTER, materialCostPaid: { ...BILL }, ...overrides });
  return world;
}

function act(world: WorldState, unit: string, call: ToolCallInput, subticks = 80): WorldState {
  const res = runBatch(world, unit, 1_001_000, [call]);
  expect(res.commandResults[0]?.fault?.message ?? "accepted").toBe("accepted");
  return advanceSubticks(res.state, subticks, 1_001_000).state;
}

const traces = (world: WorldState, h3 = H3_CENTER): string[] => (world.cells[h3]!.traces ?? []).map((t) => `${t.byCallsign} ${t.act}`);
const heard = (world: WorldState, unit: string): string => world.agents[unit]!.pendingEvents.map((e) => e.summary).join("\n");

test("first law: a structure nobody works on fades, faster in a storm, whoever's it is", () => {
  const hours = 5;
  const left = (world: WorldState): number => advanceSubticks(world, hours * STEPS_PER_HOUR).state.structures.str_d!.integrityPct;
  const calm = 100 - left(worldWithDepot());
  expect(calm).toBeCloseTo(hours * CATALOGUE.wear.structurePctPerHour, 6);
  const stormy = worldWithDepot();
  stormy.activeEvents.push({
    eventId: "w", kind: "acid_monsoon", startedAtEpochMin: 0, endsAtEpochMin: 99_999, precursorAtEpochMin: 0,
    precursorEmitted: true, activeEmitted: true, endedEmitted: false, warnedUnitIds: [], area: OVERHEAD,
  });
  expect(100 - left(stormy)).toBeCloseTo(calm * CATALOGUE.wear.stormFactor, 6);
});

test("first law: worn below half it stops working, at nothing it falls in and gives back what is left", () => {
  const failing = advanceSubticks(worldWithDepot({ integrityPct: 50.01, storageInventory: { copper: 7 } }), STEPS_PER_HOUR).state;
  expect(failing.structures.str_d!.status).toBe("FAULTED");
  expect(heard(failing, "own")).toContain("out of service until somebody repairs it");

  failing.structures.str_d!.integrityPct = 0.01;
  const gone = advanceSubticks(failing, STEPS_PER_HOUR).state;
  expect(gone.structures.str_d).toBeUndefined();
  expect(gone.cells[H3_CENTER]!.groundItems).toEqual({ scrap_steel: 58, aggregate: 52, copper: 7 });
  expect(heard(gone, "own")).toContain("rusted through and fell in");
});

test("first law: hulls fade too, a sealed one more slowly, and old wrecks crumble to the ground", () => {
  const world = worldWithDepot();
  world.agents.own!.lifecycleState = "SEALED_STANDBY";
  world.agents.own!.uplinkLost = true;
  world.wrecks.w1 = { wreckId: "w1", formerSerial: "s", formerCallsign: "OLD-1", formerAgentId: "x", h3Index: H3_EAST, createdAtEpochMin: 360 - CATALOGUE.wear.wreckLastsHours * 60, recoverableScrapSteel: 220, inventory: { copper: 5 }, auxRetrofits: [] };
  const after = advanceSubticks(world, 2 * STEPS_PER_HOUR).state;
  const lost = (id: string): number => 100 - after.agents[id]!.chassis.hullPct;
  expect(lost("str")).toBeCloseTo(2 * CATALOGUE.wear.hullPctPerHour, 6);
  expect(lost("own")).toBeCloseTo(lost("str") * CATALOGUE.wear.sealedHullFactor, 6);
  expect(after.wrecks.w1).toBeUndefined();
  expect(after.cells[H3_EAST]!.groundItems).toEqual({ scrap_steel: 220, copper: 5 });
});

test("first law: keeping a thing up takes steel, and no steel is refused before the work", () => {
  const world = worldWithDepot({ integrityPct: 40, status: "FAULTED" });
  const repair = { tool: "service", targetId: "str_d", action: "repair" } as const;
  expect(runBatch(world, "str", 1_001_000, [repair]).commandResults[0]?.fault?.message).toContain("takes scrap_steel");
  world.agents.str!.inventory = { scrap_steel: 50 };
  const mended = act(world, "str", repair, 6);
  expect(mended.structures.str_d).toMatchObject({ integrityPct: 75, status: "OPERATIONAL" });
  const structureKg = 170;
  expect(50 - mended.agents.str!.inventory.scrap_steel!).toBeCloseTo((structureKg * CATALOGUE.wear.repairSteelShare * 35) / 100, 3);
});

test("a lost chassis stays lost: the foundry offers a new one instead of bringing it back", () => {
  const world = worldWithDepot();
  world.agents.own!.chassis.hullPct = 0;
  const wrecked = stepKernel(world, { type: "SUBTICK", nowMs: 2_000_000 }, CATALOGUE).state;
  const { dueRealMs } = wrecked.timers.find((t) => t.kind === "FOUNDRY_REBUILD")!;
  const later = stepKernel(wrecked, { type: "SUBTICK", nowMs: dueRealMs + 1000 }, CATALOGUE);
  expect(later.state.agents.own!.lifecycleState).toBe("DESTROYED");
  expect(later.events.find((e) => e.type === "FOUNDRY_CHASSIS_READY")).toMatchObject({ targetNodeId: "node-a" });
  expect(later.state.timers).toHaveLength(0);
});

test("second law: a stranger can build beside, refit and take apart what stands within reach", () => {
  const world = worldWithDepot();
  world.agents.str!.inventory = { scrap_steel: 130, copper: 30, silicon_waste: 30, aggregate: 60 };
  const beside = act(world, "str", { tool: "build", template: "solar_pad" });
  expect(Object.values(beside.structures).map((s) => s.ownerNodeId).sort()).toEqual(["node-a", "node-b"]);
  const refitted = act(beside, "str", { tool: "service", targetId: "str_d", action: "upgrade" });
  expect(refitted.structures.str_d!.tier).toBe(2);
  const taken = act(refitted, "str", { tool: "dismantle", structureId: "str_d" }, 200);
  expect(taken.structures.str_d).toBeUndefined();
  expect(taken.cells[H3_CENTER]!.groundItems.scrap_steel).toBeGreaterThan(0);
});

test("second law: what holds is weight, soundness and a lock, never whose it is", () => {
  const minutes = (world: WorldState, unit: string): number => runBatch(world, unit, 1_001_000, [{ tool: "dismantle", structureId: "str_d" }]).state.agents[unit]!.taskQueue[0]!.totalMin;
  const sound = worldWithDepot();
  sound.agents.own!.h3Index = H3_CENTER;
  expect(minutes(sound, "str")).toBe(minutes(sound, "own"));
  expect(minutes(worldWithDepot({ integrityPct: 40 }), "str")).toBeLessThan(minutes(sound, "str") / 2);
  expect(minutes(worldWithDepot({ materialCostPaid: { scrap_steel: 700 } }), "str")).toBeGreaterThan(minutes(sound, "str") * 4);

  const locked = worldWithDepot({ locked: true });
  const takeDown = { tool: "dismantle", structureId: "str_d" } as const;
  expect(runBatch(locked, "str", 1_001_000, [takeDown]).commandResults[0]?.fault?.code).toBe("STRUCTURE_LOCKED");
  const forced = act(locked, "str", { tool: "engage", verb: "sabotage", targetId: "str_d" }, 10);
  expect(runBatch(forced, "str", 1_400_000, [takeDown]).commandResults[0]?.ok).toBe(true);
});

test("second law: a chassis that holds a pass can be pushed off it from the next cell", () => {
  const world = createFixtureWorld([makeUnit("own", "HOLD-1", H3_EAST, "BUILDER", "node-a"), makeUnit("str", "PUSH-1", H3_CENTER, "BUILDER", "node-b")]);
  const held = act(world, "own", { tool: "engage", verb: "occupy", targetId: "here" }, 10);
  expect(held.cells[H3_EAST]!.occupiedByUnitId).toBe("own");
  const freed = act(held, "str", { tool: "engage", verb: "sabotage", targetId: "own" }, 10);
  expect(freed.cells[H3_EAST]!.occupiedByUnitId).toBeNull();
  expect(traces(freed, H3_EAST)).toContain("PUSH-1 pushed HOLD-1 off its hold");
});

test("third law: good or bad, work leaves a trace with a name, and it outlives the thing itself", () => {
  const world = worldWithDepot({ integrityPct: 60, storageInventory: { copper: 20 } });
  world.agents.str!.inventory = { scrap_steel: 40 };
  world.agents.own!.h3Index = H3_EAST;
  let after = act(world, "str", { tool: "service", targetId: "str_d", action: "repair" }, 6);
  after = act(after, "str", { tool: "cargo", op: "withdraw", item: "copper", targetId: "str_d" }, 6);
  after = act(after, "str", { tool: "extract", material: "carbon_slag", targetKg: 20 }, 10);
  after = act(after, "str", { tool: "extract", material: "carbon_slag", targetKg: 20 }, 10);
  after = act(after, "str", { tool: "dismantle", structureId: "str_d" }, 120);
  expect(traces(after)).toEqual([
    "STRANGER-1 repaired storage_depot str_d",
    "STRANGER-1 took copper from storage_depot str_d",
    "STRANGER-1 dug carbon_slag",
    "STRANGER-1 took apart storage_depot str_d of NODE:node-a",
  ]);
});

test("third law: an owner out of sight hears that, not who; the ground tells whoever comes and looks", () => {
  const far = worldWithDepot();
  far.agents.own!.h3Index = "8828308000fffff";
  const forced = act(far, "str", { tool: "engage", verb: "sabotage", targetId: "str_d" }, 10);
  expect(heard(forced, "own")).toContain("traces on that cell may tell");
  expect(heard(forced, "own")).not.toContain("STRANGER-1");
  forced.agents.own!.h3Index = H3_CENTER;
  const read = runBatch(forced, "own", 1_500_000, [{ tool: "inspect", targetId: "str_d" }]).commandResults[0]?.summary;
  expect(read).toContain("STRANGER-1 (NODE:node-b) damaged storage_depot str_d");
});

test("third law: help seen is remembered in the ledger as plainly as harm", () => {
  const world = worldWithDepot({ integrityPct: 60 });
  world.agents.str!.inventory = { scrap_steel: 40 };
  const helped = act(world, "str", { tool: "service", targetId: "str_d", action: "repair" }, 6);
  const harmed = act(helped, "str", { tool: "engage", verb: "sabotage", targetId: "str_d" }, 10);
  expect(harmed.agents.own!.contactsLedger.str!.deeds).toEqual([`repaired str_d @ h3:${H3_CENTER}`, `damaged str_d @ h3:${H3_CENTER}`]);
});

test("traces fade as well", () => {
  const world = worldWithDepot();
  const old = { byAgentId: "x", byCallsign: "OLD-1", byNodeId: "n", act: "dug copper", epochMin: 360 - CATALOGUE.wear.traceLastsHours * 60 };
  world.cells[H3_CENTER]!.traces = [old, { ...old, act: "dug silicon_waste", epochMin: 360 }];
  expect(traces(advanceSubticks(world, STEPS_PER_HOUR).state)).toEqual(["OLD-1 dug silicon_waste"]);
});

test("goods left in escrow are not lost with the depot: they lie open and their owner is told", () => {
  const world = worldWithDepot({ tier: 2, escrowOffers: [{ offerId: "o1", structureId: "str_d", sellerAgentId: "own", sellerNodeId: "node-a", offerItem: "copper", offerQty: 9, requestItem: "scrap_steel", requestQty: 5, createdAtEpochMin: 0 }] });
  const taken = act(world, "str", { tool: "dismantle", structureId: "str_d" }, 120);
  expect(taken.cells[H3_CENTER]!.groundItems.copper).toBe(9);
  expect(heard(taken, "own")).toContain("9 kg copper of yours from its escrow locker lies open on the ground");
});
