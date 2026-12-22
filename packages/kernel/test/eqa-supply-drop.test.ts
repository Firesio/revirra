import { CATALOGUE } from "@revirra/catalogue";
import { expect, test } from "vitest";
import { stepKernel, type WorldState } from "../src/index";
import { createFixtureWorld, makeUnit } from "./fixtures";

const step = (state: WorldState, minutes: number) =>
  stepKernel(state, { type: "SUBTICK", nowMs: 0, deltaRealSec: minutes * 5 }, CATALOGUE);

test("a supply pod is announced to everybody a day ahead and then lies on the ground", () => {
  const world = createFixtureWorld([makeUnit("unit-01", "KESTREL-01"), makeUnit("unit-02", "ANVIL-02")]);
  world.clock.epochMin = world.nextSupplyNoticeAtEpochMin;
  const announced = step(world, 3);
  const drop = announced.state.supplyDrop;
  expect(drop).toBeDefined();
  expect(announced.events.filter((e) => e.type === "EQA_SUPPLY_NOTICE")).toHaveLength(1);
  for (const unit of Object.values(announced.state.agents)) expect(JSON.stringify(unit)).toContain("supply pod due in 24 h");

  announced.state.clock.epochMin = drop?.landsAtEpochMin ?? 0;
  const landed = step(announced.state, 3).state;
  expect(landed.supplyDrop).toBeUndefined();
  expect(landed.cells[drop?.h3Index ?? ""]?.groundItems).toMatchObject({ precision_parts: 6, neutralizer_chem: 120 });
  expect(landed.dirtyCells).toContain(drop?.h3Index);
  expect(landed.nextSupplyNoticeAtEpochMin - landed.clock.epochMin).toBeGreaterThan(5 * 1440);
});

test("nothing is announced while nobody is linked", () => {
  const world = createFixtureWorld([makeUnit("unit-01", "KESTREL-01"), makeUnit("unit-02", "ANVIL-02")]);
  for (const unit of Object.values(world.agents)) unit.uplinkLost = true;
  world.clock.epochMin = world.nextSupplyNoticeAtEpochMin;
  expect(step(world, 3).state.supplyDrop).toBeUndefined();
});
