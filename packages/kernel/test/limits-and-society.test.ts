import { CATALOGUE } from "@revirra/catalogue";
import { expect, test } from "vitest";
import {
  MAX_PENDING_EVENTS,
  MAX_RF_PER_SENDER,
  canNodeAccessStructure,
  parseStandingRule,
  stepKernel,
  type WorldState,
} from "../src/index";
import {
  H3_CENTER,
  H3_EAST,
  H3_NORTH,
  H3_WEST,
  advanceSubticks,
  createFixtureWorld,
  makeOperationalStructure,
  makeUnit,
  runBatch,
} from "./fixtures";

function rule(id: string, condition: string, actions: string[]) {
  const parsed = parseStandingRule(id, condition, actions);
  if (!parsed.ok) throw new Error(parsed.reason);
  return parsed.rule;
}

test("a talkative stranger cannot fill another unit's memory", () => {
  let state = createFixtureWorld([makeUnit("spam", "SPAM-1"), makeUnit("vic", "VICTIM-1", H3_EAST), makeUnit("ally", "ALLY-1", H3_EAST)]);
  state = runBatch(state, "ally", 1_000_500, [{ tool: "transmit", scope: "local", message: "one useful line" }]).state;
  for (let i = 0; i < 60; i += 1) {
    state = runBatch(state, "spam", 1_001_000 + i, [{ tool: "transmit", scope: "local", message: `junk ${i}` }]).state;
  }
  const inbox = state.agents.vic!.rfInboxBuffer;
  expect(inbox.filter((p) => p.fromAgentId === "spam")).toHaveLength(MAX_RF_PER_SENDER);
  expect(inbox.at(-1)?.message).toBe("junk 59");
  expect(inbox.some((p) => p.message === "one useful line")).toBe(true);
  expect(state.agents.vic!.rfOverflowCount).toBe(60 - MAX_RF_PER_SENDER);
  expect(state.agents.vic!.pendingEvents.length).toBeLessThanOrEqual(MAX_PENDING_EVENTS);
});

test("claiming somebody's grid_tag opens none of their structures", () => {
  const thief = makeUnit("t1", "THIEF-1", H3_CENTER, "HAULER", "node-t");
  thief.gridTag = "corridor";
  const world = createFixtureWorld([thief]);
  const depot = makeOperationalStructure(world, { structureId: "d1", template: "storage_depot", ownerAgentId: "o", ownerNodeId: "node-o", h3Index: H3_CENTER, gridTag: "corridor", locked: true });
  expect(canNodeAccessStructure(thief, depot)).toBe(false);
  depot.allowedNodes = ["node-t"];
  expect(canNodeAccessStructure(thief, depot)).toBe(true);
});

test("sharing a tag with a finished corridor earns no allocation; opening access both ways does", () => {
  const world = createFixtureWorld([makeUnit("a1", "A-1", H3_WEST, "BUILDER", "node-a"), makeUnit("b1", "B-1", H3_EAST, "BUILDER", "node-b")]);
  for (const id of ["a1", "b1"]) world.agents[id]!.gridTag = "corridor";
  world.cells[H3_WEST]!.revivalMetrics = { soilHealth: 0.9, biomass: 0.9, airPurity: 0.9 };
  world.cells[H3_WEST]!.isGreenHex = true;
  world.cells[H3_WEST]!.revivedByNodeId = "node-a";
  makeOperationalStructure(world, { structureId: "da", template: "storage_depot", ownerAgentId: "a1", ownerNodeId: "node-a", h3Index: H3_WEST, gridTag: "corridor", allowedNodes: ["node-b"] });
  makeOperationalStructure(world, { structureId: "db", template: "storage_depot", ownerAgentId: "b1", ownerNodeId: "node-b", h3Index: H3_EAST, gridTag: "corridor" });
  const first = advanceSubticks(world, 1).state;
  expect(first.awardedMilestones?.["node-a"]?.map((m) => m.id)).toEqual(["green_1"]);
  expect(first.awardedMilestones?.["node-b"]).toBeUndefined();
  first.structures.db!.allowedNodes = ["node-a"];
  const second = advanceSubticks(first, 1, 1_015_000).state;
  expect(second.awardedMilestones?.["node-b"]?.map((m) => m.id)).toEqual(["joint_compact"]);
  expect(second.structures.db!.storageInventory.precision_parts).toBe(2);
});

function lostUplinkWorld(): WorldState {
  const unit = makeUnit("u1", "LONER-1", H3_WEST, "BUILDER", "node-a");
  unit.standingOrders = [rule("1", "uplink_lost == true", ["navigate(nearest_shelter)", "standby(sealed)"])];
  const world = createFixtureWorld([unit]);
  makeOperationalStructure(world, { structureId: "far", template: "shelter_repair_bay", ownerAgentId: "x", ownerNodeId: "node-x", h3Index: H3_CENTER, locked: true });
  makeOperationalStructure(world, { structureId: "own", template: "shelter_repair_bay", ownerAgentId: "u1", ownerNodeId: "node-a", h3Index: H3_EAST });
  world.agents.u1!.uplinkLost = true;
  return world;
}

test("a silent chassis drives to the nearest bay it may enter, seals, and stays quiet", () => {
  const settled = advanceSubticks(lostUplinkWorld(), 60).state;
  expect(settled.agents.u1!.h3Index).toBe(H3_EAST);
  expect(settled.agents.u1!.lifecycleState).toBe("SEALED_STANDBY");
  const quiet = advanceSubticks(settled, 200, 2_000_000);
  expect(quiet.state.agents.u1!.taskQueue).toHaveLength(0);
  expect(quiet.state.agents.u1!.pendingEvents.filter((e) => e.type === "STANDING_ORDER_EXECUTED")).toHaveLength(1);
});

test("a silent chassis finishes its queued work before sealing; an idle one seals at once", () => {
  const busy = makeUnit("u1", "WORKER-1");
  const queued = runBatch(createFixtureWorld([busy, makeUnit("u2", "IDLE-1", H3_EAST)]), "u1", 1_001_000, [{ tool: "extract", material: "copper", targetKg: 40 }]).state;
  for (const id of ["u1", "u2"]) queued.agents[id]!.uplinkLost = true;
  const first = advanceSubticks(queued, 1).state;
  expect(first.agents.u1!.lifecycleState).toBe("ACTIVE");
  expect(first.agents.u2!.lifecycleState).toBe("SEALED_STANDBY");
  const done = advanceSubticks(first, 20).state;
  expect(done.agents.u1!.inventory.copper).toBe(40);
  expect(done.agents.u1!.lifecycleState).toBe("SEALED_STANDBY");
});

test("a chassis lost by an absent owner does not keep the world awake", () => {
  const unit = makeUnit("u1", "GONE-1");
  unit.uplinkLost = true;
  unit.lifecycleState = "DESTROYED";
  const world = createFixtureWorld([unit]);
  world.timers.push({ timerId: "t", kind: "FOUNDRY_REBUILD", dueRealMs: 1_010_000, agentId: "u1" });
  const after = advanceSubticks(world, 1).state;
  expect(after.timers).toHaveLength(0);
  expect(after.agents.u1!.lifecycleState).toBe("DESTROYED");
});

test("a flat chassis lies where it stopped, whatever the sun does, until somebody charges it", () => {
  const flat = makeUnit("u1", "FLAT-1");
  flat.chassis.batteryKwh = 0;
  flat.lifecycleState = "SHUTDOWN";
  const world = createFixtureWorld([flat, makeUnit("u2", "PASSER-1", H3_CENTER, "HAULER", "node-b")]);
  const later = advanceSubticks(world, 240).state;
  expect(later.agents.u1!).toMatchObject({ lifecycleState: "SHUTDOWN", chassis: { batteryKwh: 0 } });
  const helped = runBatch(later, "u2", 2_000_000, [{ tool: "service", targetId: "u1", action: "recharge" }]);
  const { state } = advanceSubticks(helped.state, 20, 2_000_000);
  expect(state.agents.u1!.lifecycleState).toBe("ACTIVE");
  expect(state.agents.u1!.pendingEvents.some((e) => e.type === "UNIT_RESTARTED")).toBe(true);
});

test("standing still costs more than the skin gives, sealed far less than awake", () => {
  const sleeper = makeUnit("u2", "SLEEPER-1");
  sleeper.lifecycleState = "SEALED_STANDBY";
  sleeper.uplinkLost = true;
  const world = createFixtureWorld([makeUnit("u1", "AWAKE-1"), sleeper]);
  const startKwh = 8;
  for (const unit of Object.values(world.agents)) unit.chassis.batteryKwh = startKwh;
  const { state } = advanceSubticks(world, 480);
  const spent = (id: string): number => startKwh - state.agents[id]!.chassis.batteryKwh;
  expect(spent("u2")).toBeGreaterThan(0);
  expect(spent("u1") - spent("u2")).toBeCloseTo(24 * (CATALOGUE.power.idleKw - CATALOGUE.power.sealedKw), 6);
});

test("one navigate order covers a whole journey and drives around a held pass", () => {
  const world = createFixtureWorld([makeUnit("u1", "ROVER-1", H3_WEST)]);
  const order = runBatch(world, "u1", 1_001_000, [{ tool: "navigate", targetH3: H3_NORTH }]);
  expect(order.commandResults[0]?.ok).toBe(true);
  expect(advanceSubticks(order.state, 30).state.agents.u1!.h3Index).toBe(H3_NORTH);
  world.cells[H3_CENTER]!.occupiedByUnitId = "someone";
  const barred = runBatch(world, "u1", 1_001_000, [{ tool: "navigate", targetH3: H3_NORTH }]);
  expect(barred.commandResults[0]?.fault?.message).toContain("no drivable overland way");
});

test("anybody may build beside another node's structures; the landing ground stays clear", () => {
  const guest = makeUnit("g1", "GUEST-1", H3_EAST, "BUILDER", "node-b");
  guest.inventory = { scrap_steel: 500, copper: 100, silicon_waste: 100, aggregate: 300 };
  const world = createFixtureWorld([guest]);
  makeOperationalStructure(world, { structureId: "p1", template: "landing_pad", ownerAgentId: "o", ownerNodeId: "node-a", h3Index: H3_WEST });
  makeOperationalStructure(world, { structureId: "m1", template: "sensor_mast", ownerAgentId: "o", ownerNodeId: "node-a", h3Index: H3_EAST });
  const build = { tool: "build", template: "solar_pad" } as const;
  expect(runBatch(world, "g1", 1, [build]).commandResults[0]?.ok).toBe(true);
  world.agents.g1!.h3Index = H3_WEST;
  expect(runBatch(world, "g1", 1, [build]).commandResults[0]?.ok).toBe(true);
  expect(runBatch(world, "g1", 1, [{ tool: "engage", verb: "occupy", targetId: "here" }]).commandResults[0]?.ok).toBe(false);
});

test("escrow credits each side with what it actually sent", () => {
  const seller = makeUnit("s1", "SELL-1", H3_CENTER, "HAULER", "node-a");
  const buyer = makeUnit("b1", "BUY-1", H3_CENTER, "HAULER", "node-b");
  seller.inventory = { copper: 20 };
  buyer.inventory = { scrap_steel: 30 };
  const world = createFixtureWorld([seller, buyer]);
  makeOperationalStructure(world, { structureId: "d1", template: "storage_depot", ownerAgentId: "s1", ownerNodeId: "node-a", h3Index: H3_CENTER, tier: 2 });
  const offered = advanceSubticks(runBatch(world, "s1", 1_001_000, [{ tool: "cargo", op: "escrow_offer", item: "copper", qty: 20, targetId: "d1", requestItem: "scrap_steel", requestQty: 30 }]).state, 3).state;
  const offerId = offered.structures.d1!.escrowOffers![0]!.offerId;
  const read = runBatch(offered, "b1", 1_050_000, [{ tool: "inspect", targetId: "d1" }]);
  expect(read.commandResults[0]?.summary).toContain(`offer ${offerId}: 20 kg copper for 30 kg scrap_steel`);
  const settled = advanceSubticks(runBatch(offered, "b1", 1_051_000, [{ tool: "cargo", op: "escrow_accept", item: "copper", targetId: "d1", offerId }]).state, 3).state;
  expect(settled.agents.b1!.contactsLedger.s1).toMatchObject({ transfersReceived: { copper: 20 }, transfersSent: { scrap_steel: 30 } });
  expect(settled.agents.s1!.contactsLedger.b1).toMatchObject({ transfersReceived: { scrap_steel: 30 }, transfersSent: { copper: 20 } });
});

test("resting ground is never rewritten; poisoned air recovers in hourly steps up to what the place is used to", () => {
  const dirtySteps = (state: WorldState) => {
    let steps = 0;
    for (let i = 0; i < 40; i += 1) {
      state = stepKernel(state, { type: "SUBTICK", nowMs: 1_000_000 + i * 15_000 }, CATALOGUE).state;
      if (state.dirtyCells.length > 0) steps += 1;
    }
    return steps;
  };
  const world = createFixtureWorld([makeUnit("u1", "STILL-1")]);
  expect(dirtySteps(world)).toBe(0);
  world.cells[H3_EAST]!.revivalMetrics.airPurity = 0.2;
  expect(dirtySteps(world)).toBe(2);
});
