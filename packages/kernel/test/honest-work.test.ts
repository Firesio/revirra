import { expect, test } from "vitest";
import type { ToolCallInput, WorldState } from "../src/index";
import { H3_CENTER, H3_EAST, H3_NORTH, H3_WEST, advanceSubticks, createFixtureWorld, makeOperationalStructure, makeUnit, runBatch } from "./fixtures";

const order = (world: WorldState, call: ToolCallInput, unit = "u1") => runBatch(world, unit, 1_001_000, [call]);
const refusal = (world: WorldState, call: ToolCallInput, unit = "u1"): string => order(world, call, unit).commandResults[0]?.fault?.message ?? "accepted";
const lines = (world: WorldState, unit = "u1"): string => world.agents[unit]!.pendingEvents.map((e) => e.summary).join("\n");

function oneUnit(loadout: "BUILDER" | "HAULER" = "BUILDER", h3 = H3_CENTER): WorldState {
  return createFixtureWorld([makeUnit("u1", "ONE-1", h3, loadout, "node-a")]);
}

test("a sealed chassis always opens again when its wait is called off", () => {
  for (const which of ["all", "id"] as const) {
    const sealed = advanceSubticks(order(oneUnit(), { tool: "standby", mode: "sealed", durationMin: 30 }).state, 2).state;
    expect(sealed.agents.u1!.lifecycleState).toBe("SEALED_STANDBY");
    expect(refusal(sealed, { tool: "survey" })).toMatch(/sealed for another \d+ min: abort\('all'\)/);
    const taskId = which === "all" ? "all" : sealed.agents.u1!.taskQueue[0]!.taskId;
    const open = order(sealed, { tool: "abort", taskId });
    expect(open.commandResults[0]?.ok).toBe(true);
    expect(open.state.agents.u1!).toMatchObject({ lifecycleState: "ACTIVE", standbyMode: "none", standbyUntilEpochMin: null });
    expect(order(open.state, { tool: "survey" }).commandResults[0]?.ok).toBe(true);
  }
});

test("aborting all empties the queue and says what was dropped", () => {
  const queued = runBatch(oneUnit(), "u1", 1, [
    { tool: "extract", material: "copper", targetKg: 20 },
    { tool: "navigate", targetH3: H3_EAST },
  ]).state;
  const stopped = order(queued, { tool: "abort", taskId: "all" });
  expect(stopped.state.agents.u1!.taskQueue).toHaveLength(0);
  expect(stopped.commandResults[0]?.summary).toContain("navigate taken off the queue");
  expect(refusal(oneUnit(), { tool: "abort", taskId: "tsk_9" })).toContain("The queue is empty");
});

test("work that can do nothing is refused with the reason", () => {
  const world = oneUnit();
  expect(refusal(world, { tool: "extract", material: "neutralizer_chem", targetKg: 20 })).toContain("no neutralizer_chem deposit in this cell. Deposits here: scrap_steel, copper, carbon_slag");
  expect(refusal(world, { tool: "scavenge" })).toBe("accepted");
  expect(refusal(world, { tool: "cargo", op: "drop", item: "copper" })).toContain("no copper aboard");
  expect(refusal(world, { tool: "cargo", op: "deposit", item: "all" })).toContain("no storage_depot here");
  expect(refusal(world, { tool: "service", targetId: "self", action: "repair" })).toContain("nothing to repair");
  world.agents.u1!.chassis.batteryKwh = 3;
  expect(refusal(world, { tool: "service", targetId: "self", action: "recharge" })).toContain("nothing to charge from here");
});

test("a dig loads only what the rack holds and says so; an interrupted one keeps its share", () => {
  const world = oneUnit();
  const full = advanceSubticks(order(world, { tool: "extract", material: "scrap_steel", targetKg: 400 }).state, 60).state;
  const loaded = full.agents.u1!.inventory.scrap_steel!;
  expect(loaded).toBeLessThan(400);
  expect(loaded + full.cells[H3_CENTER]!.resources.scrap_steel!).toBeCloseTo(500);
  expect(lines(full)).toMatch(/kg scrap_steel loaded of 400 asked, no room for more in the rack/);
  expect(refusal(full, { tool: "extract", material: "scrap_steel", targetKg: 5 })).toContain("no room for more");
  const digging = advanceSubticks(order(world, { tool: "extract", material: "scrap_steel", targetKg: 80 }).state, 3).state;
  const stopped = order(digging, { tool: "abort", taskId: "all" });
  expect(stopped.state.agents.u1!.inventory.scrap_steel).toBeGreaterThan(20);
  expect(stopped.commandResults[0]?.summary).toContain("kg scrap_steel loaded");
});

test("a whole plan can be queued; when a step fails the rest is dropped with it", () => {
  const world = oneUnit("BUILDER", H3_WEST);
  world.agents.u1!.inventory = { silicon_waste: 30, copper: 10 };
  const plan = runBatch(world, "u1", 1, [
    { tool: "navigate", targetH3: H3_CENTER },
    { tool: "extract", material: "scrap_steel", targetKg: 45 },
    { tool: "build", template: "solar_pad" },
    { tool: "navigate", targetH3: H3_EAST },
  ]);
  expect(plan.commandResults.map((r) => r.ok)).toEqual([true, true, true, true]);
  expect(plan.commandResults[2]?.summary).toContain("NOTE: as things stand now it could not start: still missing");
  const done = advanceSubticks(plan.state, 120).state;
  expect(Object.values(done.structures).map((s) => [s.template, s.status, s.h3Index])).toEqual([["solar_pad", "OPERATIONAL", H3_CENTER]]);
  expect(done.agents.u1!.h3Index).toBe(H3_EAST);
  plan.state.cells[H3_CENTER]!.resources = {};
  const failed = advanceSubticks(plan.state, 40).state;
  expect(failed.agents.u1!).toMatchObject({ h3Index: H3_CENTER, taskQueue: [] });
  expect(lines(failed)).toMatch(/\[CMD_FAILED #\S+\] extract: no scrap_steel deposit .* dropped with it: #\S+ build, #\S+ navigate/);
});

test("an interrupted build is taken up again without paying twice", () => {
  const world = oneUnit();
  world.agents.u1!.inventory = { scrap_steel: 40, copper: 10, silicon_waste: 30 };
  const begun = advanceSubticks(order(world, { tool: "build", template: "solar_pad" }).state, 2).state;
  const stopped = order(begun, { tool: "abort", taskId: "all" });
  expect(stopped.commandResults[0]?.summary).toContain("stands unfinished");
  const [shell] = Object.values(stopped.state.structures);
  expect(refusal(stopped.state, { tool: "service", targetId: shell!.structureId, action: "repair" })).toContain("never finished");
  const resumed = advanceSubticks(order(stopped.state, { tool: "build", template: "solar_pad" }).state, 30).state;
  expect(Object.values(resumed.structures).map((s) => s.status)).toEqual(["OPERATIONAL"]);
});

test("recharging goes on until the battery is full, from the bus the turbine feeds", () => {
  const world = oneUnit();
  makeOperationalStructure(world, { structureId: "tap", template: "geothermal_tap", ownerAgentId: "u1", ownerNodeId: "node-a", h3Index: H3_CENTER });
  world.cells[H3_CENTER]!.geothermalIndex = 0.9;
  world.agents.u1!.chassis.batteryKwh = 2;
  const after = advanceSubticks(order(world, { tool: "service", targetId: "self", action: "recharge" }).state, 80).state;
  expect(after.agents.u1!.taskQueue).toHaveLength(0);
  expect(lines(after)).toMatch(/recharge: \+\d+\.\d kWh, battery of ONE-1 at 100%/);
  expect(order(after, { tool: "inspect", targetId: "tap" }).commandResults[0]?.summary).toMatch(/delivers \d+\.\d kW now, cell bus holds \d+\.\d kWh/);
});

test("only the owning node may configure, and unknown settings are named", () => {
  const world = createFixtureWorld([makeUnit("u1", "ONE-1", H3_CENTER, "BUILDER", "node-a"), makeUnit("u2", "TWO-1", H3_CENTER, "BUILDER", "node-b")]);
  makeOperationalStructure(world, { structureId: "d1", template: "storage_depot", ownerAgentId: "gone", ownerNodeId: "node-a", h3Index: H3_CENTER, allowedNodes: ["node-b"] });
  expect(refusal(world, { tool: "configure", structureId: "d1", settings: { allow_nodes: [] } }, "u2")).toContain("belongs to NODE:node-a");
  expect(refusal(world, { tool: "configure", structureId: "d1", settings: { foo: 1 } })).toContain("cannot set foo");
  expect(refusal(world, { tool: "dismantle", structureId: "d1" }, "u2")).toContain("belongs to NODE:node-a");
  expect(refusal(world, { tool: "dismantle", structureId: "d1" })).toBe("accepted");
});

test("a stranger's chassis is towed only when it cannot move at all", () => {
  const world = createFixtureWorld([makeUnit("u1", "ONE-1", H3_CENTER, "HAULER", "node-a"), makeUnit("u2", "TWO-1", H3_CENTER, "BUILDER", "node-b")]);
  const tow = { tool: "service", targetId: "u2", action: "tow", targetH3: H3_NORTH } as const;
  world.agents.u2!.chassis.batteryKwh = 1;
  expect(refusal(world, tow)).toContain("can still drive");
  world.agents.u2!.lifecycleState = "SHUTDOWN";
  const towed = advanceSubticks(order(world, tow).state, 20).state;
  expect(towed.agents.u2!.h3Index).toBe(H3_NORTH);
  expect(towed.agents.u2!.contactsLedger.u1?.hostileActs).toEqual([]);
});

test("sabotage nobody saw does not name anybody to the owner", () => {
  const owner = makeUnit("own", "OWNER-1", H3_WEST, "BUILDER", "node-a");
  const world = createFixtureWorld([owner, makeUnit("riv", "RIVAL-1", H3_EAST, "BUILDER", "node-b")]);
  makeOperationalStructure(world, { structureId: "d1", template: "storage_depot", ownerAgentId: "own", ownerNodeId: "node-a", h3Index: H3_EAST });
  const hit = advanceSubticks(order(world, { tool: "engage", verb: "sabotage", targetId: "d1" }, "riv").state, 8).state;
  expect(hit.structures.d1!.integrityPct).toBeLessThan(100);
  expect(lines(hit, "own")).toContain("Somebody forced d1");
  expect(lines(hit, "own")).not.toContain("RIVAL");
  expect(hit.agents.own!.contactsLedger.riv).toBeUndefined();
});

test("a neutralizer without water stops instead of eating its chemical", () => {
  const world = oneUnit();
  makeOperationalStructure(world, { structureId: "n1", template: "soil_neutralizer", ownerAgentId: "u1", ownerNodeId: "node-a", h3Index: H3_CENTER, storageInventory: { neutralizer_chem: 20 } });
  makeOperationalStructure(world, { structureId: "tap", template: "geothermal_tap", ownerAgentId: "u1", ownerNodeId: "node-a", h3Index: H3_CENTER });
  const dry = advanceSubticks(world, 20).state;
  expect(dry.structures.n1!.storageInventory.neutralizer_chem).toBe(20);
  expect(order(dry, { tool: "inspect", targetId: "n1" }).commandResults[0]?.summary).toContain("STOPPED: no fresh_water within reach");
  dry.cells[H3_CENTER]!.groundItems = { fresh_water: 25 };
  const wet = advanceSubticks(dry, 60).state;
  expect(wet.cells[H3_CENTER]!.revivalMetrics.soilHealth).toBeGreaterThan(0.25);
});

test("strip digging is faster but wastes part of the deposit", () => {
  const strip = advanceSubticks(order(oneUnit(), { tool: "extract", material: "copper", targetKg: 40, mode: "strip" }).state, 10).state;
  expect(strip.agents.u1!.inventory.copper).toBe(40);
  expect(strip.cells[H3_CENTER]!.resources.copper).toBe(40);
});

test("a standing order drives to ground whose maps are not at hand yet, once they are", () => {
  const world = oneUnit("BUILDER", H3_WEST);
  const unit = world.agents.u1!;
  unit.standingOrders = [{ id: "1", condition: "battery_below", threshold: 95, actions: [{ tool: "navigate", target: H3_CENTER }] }];
  unit.chassis.batteryKwh = 8;
  const centre = world.cells[H3_CENTER]!;
  delete world.cells[H3_CENTER];
  const waiting = advanceSubticks(world, 3).state;
  expect(waiting.agents.u1!.taskQueue[0]?.input).toMatchObject({ tool: "navigate", targetH3: H3_CENTER });
  waiting.cells[H3_CENTER] = centre;
  expect(advanceSubticks(waiting, 40).state.agents.u1!.h3Index).toBe(H3_CENTER);
});

test("a standing order says what it replaces and never points at a structure that is not there", () => {
  const set = (target: string): ToolCallInput => ({ tool: "standing_order", op: "set", rule: { id: "1", condition: "battery_below", threshold: 20, actions: [{ tool: "navigate", target }] } });
  const first = order(oneUnit(), set(H3_EAST));
  expect(first.commandResults[0]?.summary).toContain("latched 1: when battery_pct < 20");
  expect(order(first.state, set("nearest_shelter")).commandResults[0]?.summary).toContain(`it replaces 1: when battery_pct < 20 -> navigate(${H3_EAST})`);
  expect(refusal(first.state, set("str_00077"))).toContain("no structure str_00077");
});
