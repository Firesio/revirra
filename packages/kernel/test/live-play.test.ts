/** What agents tripped over while they played for hours: each rule here failed them once. */

import { CATALOGUE } from "@revirra/catalogue";
import { expect, test } from "vitest";
import { stepKernel } from "../src/index";
import { H3_CENTER, H3_EAST, H3_NORTH, OVERHEAD, advanceSubticks, createFixtureWorld, makeOperationalStructure, makeUnit, runBatch } from "./fixtures";

test("an order behind a long recharge says how long it will wait", () => {
  const unit = makeUnit("u1", "WAIT-1", H3_CENTER, "EXTRACTOR");
  unit.chassis.batteryKwh = 4;
  unit.inventory = { copper: 5 };
  const world = createFixtureWorld([unit]);
  makeOperationalStructure(world, { structureId: "pad", template: "solar_pad", ownerAgentId: "u1", ownerNodeId: unit.nodeId, h3Index: H3_CENTER });
  const warm = advanceSubticks(world, 1).state;
  const results = runBatch(warm, "u1", 1_100_000, [{ tool: "service", targetId: "self", action: "recharge" }, { tool: "cargo", op: "drop", item: "copper" }]).commandResults;
  expect(results[0]?.summary).not.toContain("starts in");
  const wait = /number 2 in the queue, starts in about (\d+) min/.exec(results[1]?.summary ?? "")?.[1];
  expect(Number(wait)).toBeGreaterThan(30);
});

test("the actor reads each finished piece of work once, the other side still hears of it", () => {
  const giver = makeUnit("g", "GIVE-1", H3_CENTER, "HAULER");
  giver.inventory = { copper: 10 };
  const world = createFixtureWorld([giver, makeUnit("t", "TAKE-1", H3_CENTER, "HAULER")]);
  const after = advanceSubticks(runBatch(world, "g", 1_001_000, [{ tool: "give", targetAgentId: "t", item: "copper", qty: 10 }]).state, 3).state;
  const lines = (id: string) => after.agents[id]!.pendingEvents.map((e) => e.summary).filter((s) => s.includes("copper"));
  expect(lines("g")).toHaveLength(1);
  expect(lines("g")[0]).toContain("[CMD_DONE");
  expect(lines("t")).toEqual(["GIVE-1 transferred 10 kg copper to TAKE-1"]);
});

test("a sensor_mast warns the chassis around it and not one far away", () => {
  const near = makeUnit("near", "NEAR-1", H3_EAST, "HAULER");
  const world = createFixtureWorld([near], [{
    eventId: "ev", kind: "acid_dust_front", precursorAtEpochMin: 363, startedAtEpochMin: 840, endsAtEpochMin: 1400,
    precursorEmitted: false, activeEmitted: false, endedEmitted: false, warnedUnitIds: [], area: OVERHEAD,
  }]);
  makeOperationalStructure(world, { structureId: "mast", template: "sensor_mast", ownerAgentId: "near", ownerNodeId: near.nodeId, h3Index: H3_NORTH });
  const isWarned = () => stepKernel(world, { type: "SUBTICK", nowMs: 1_015_000 }, CATALOGUE).state.agents.near!.pendingEvents.some((e) => e.type === "WEATHER_PRECURSOR");
  expect(isWarned()).toBe(true);
  const mastCell = world.cells[H3_NORTH]!;
  world.cells[H3_NORTH] = { ...mastCell, lat: mastCell.lat + 1 };
  expect(isWarned()).toBe(false);
});

test("an MK-II shelter charges and mends from the power of its cell, never from nothing", () => {
  const parked = (busKwh: number) => {
    const unit = makeUnit("u1", "PARK-1", H3_CENTER, "HAULER");
    unit.chassis.batteryKwh = 4;
    unit.chassis.hullPct = 50;
    const world = createFixtureWorld([unit]);
    world.clock.epochMin = 0;
    makeOperationalStructure(world, { structureId: "s", template: "shelter_repair_bay", ownerAgentId: "u1", ownerNodeId: unit.nodeId, h3Index: H3_CENTER, tier: 2 });
    world.cells[H3_CENTER]!.busBufferKwh = busKwh;
    const after = advanceSubticks(world, 20).state;
    return { hull: after.agents.u1!.chassis.hullPct, battery: after.agents.u1!.chassis.batteryKwh, bus: after.cells[H3_CENTER]!.busBufferKwh };
  };
  const dark = parked(0);
  const powered = parked(12);
  expect(dark.hull).toBeLessThanOrEqual(50);
  expect(powered.hull).toBeGreaterThan(51);
  expect(powered.battery - dark.battery).toBeGreaterThan(0.5);
  expect(12 - powered.bus).toBeGreaterThanOrEqual(powered.battery - dark.battery);
});
