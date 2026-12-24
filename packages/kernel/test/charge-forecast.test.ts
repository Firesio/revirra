/** What a chassis is told of a charge has to hold: how long it takes, and why nothing came (D-93). */

import { expect, test } from "vitest";
import type { WorldState } from "../src/index";
import { H3_CENTER, advanceSubticks, createFixtureWorld, makeOperationalStructure, makeUnit, runBatch } from "./fixtures";

const RECHARGE = { tool: "service", targetId: "self", action: "recharge" } as const;
const STEP_MIN = 3;

/** A turbine in weak wind, with or without a filter tower whose capacitors are empty. */
function home(windIndex: number, hasTower: boolean, crew: readonly string[] = ["a"]): WorldState {
  const units = crew.map((id) => makeUnit(id, `${id.toUpperCase()}-1`, H3_CENTER, "HAULER", "node-a"));
  for (const unit of units) unit.chassis.batteryKwh = 9;
  const state = createFixtureWorld(units);
  state.cells[H3_CENTER]!.windIndex = windIndex;
  const own = { ownerAgentId: "a", ownerNodeId: "node-a", h3Index: H3_CENTER };
  makeOperationalStructure(state, { structureId: "t", template: "wind_turbine", ...own });
  if (hasTower) makeOperationalStructure(state, { structureId: "f", template: "filter_tower", ...own });
  const warm = advanceSubticks(state, 1).state;
  warm.cells[H3_CENTER]!.busBufferKwh = 0;
  return warm;
}

const promised = (summary = ""): number => Number(/est (\d+) min/.exec(summary)?.[1]);

function takes(state: WorldState): { readonly promisedMin: number; readonly realMin: number } {
  const ordered = runBatch(state, "a", 1_001_000, [RECHARGE]);
  let world = ordered.state;
  let steps = 0;
  while ((world.agents.a?.taskQueue.length ?? 0) > 0 && steps < 1_400) {
    world = advanceSubticks(world, 1, 1_001_000 + steps * 15_000).state;
    steps += 1;
  }
  expect(world.agents.a!.pendingEvents.map((e) => e.summary).join()).toContain("battery of A-1 at 100%");
  return { promisedMin: promised(ordered.commandResults[0]?.summary), realMin: steps * STEP_MIN };
}

test.each([["a strong source", 0.8, false], ["a weak source", 0.15, false], ["a weak source beside a filter tower that fills up", 0.25, true]])("the time told for a charge from %s is the time it takes", (_, wind, hasTower) => {
  const { promisedMin, realMin } = takes(home(wind, hasTower));
  expect(Math.abs(promisedMin - realMin)).toBeLessThan(Math.max(30, realMin * 0.25));
});

test("others on the same bus make it longer, and a source too weak for the crew says so", () => {
  const alone = home(0.2, false, ["a", "b"]);
  const time = (state: WorldState): number => promised(runBatch(state, "a", 1_001_000, [RECHARGE]).commandResults[0]?.summary);
  const shared = advanceSubticks(runBatch(alone, "b", 1_001_000, [RECHARGE]).state, 1).state;
  shared.cells[H3_CENTER]!.busBufferKwh = 0;
  expect(time(shared)).toBeGreaterThan(time(alone) * 1.5);
  const starved = home(0.05, true);
  starved.cells[H3_CENTER]!.sunlightIndex = 0;
  expect(runBatch(starved, "a", 1_001_000, [RECHARGE]).commandResults[0]?.summary).toContain("the battery is not full by then with what this bus gives");
});

test("who got nothing reads where the current went, and a dead source is called dead", () => {
  const why = (state: WorldState): string => {
    const after = advanceSubticks(runBatch(state, "a", 1_001_000, [RECHARGE]).state, 60).state;
    return after.agents.a!.pendingEvents.map((e) => e.summary).join("\n");
  };
  const eaten = home(0.05, true);
  makeOperationalStructure(eaten, { structureId: "relay", template: "radio_relay", ownerAgentId: "a", ownerNodeId: "node-a", h3Index: H3_CENTER });
  expect(why(eaten)).toMatch(/no current came: the 0\.\d kW made here went to structures at work \(0\.\d kW\), the capacitors of filter_tower f/);
  expect(why(eaten)).not.toContain("nothing here delivers power");
  expect(why(home(0, false))).toContain("no current came: nothing here delivers power now");
});
