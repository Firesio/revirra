import { expect, test } from "vitest";
import type { WorldState } from "../src/index";
import { H3_CENTER, H3_EAST, H3_WEST, advanceSubticks, createFixtureWorld, makeUnit, runBatch } from "./fixtures";

const PAD_MATERIALS = { scrap_steel: 40, copper: 10, silicon_waste: 30 };
const BUILD_PAD = { tool: "build", template: "solar_pad" } as const;
const EXTRACT_STEEL = { tool: "extract", material: "scrap_steel", targetKg: 20 } as const;

function builderWorld(): WorldState {
  const unit = makeUnit("u1", "BUILD-1");
  unit.inventory = { ...PAD_MATERIALS };
  return createFixtureWorld([unit]);
}

function queuedTools(state: WorldState): string[] {
  return state.agents.u1!.taskQueue.map((t) => t.input.tool);
}

test("separate commands queue behind each other instead of replacing what is waiting", () => {
  const first = runBatch(builderWorld(), "u1", 1_001_000, [BUILD_PAD]);
  const second = runBatch(first.state, "u1", 1_002_000, [EXTRACT_STEEL]);
  const third = runBatch(second.state, "u1", 1_003_000, [EXTRACT_STEEL]);
  expect(queuedTools(third.state)).toEqual(["build", "extract", "extract"]);
});

test("materials stay in the hold until the build actually starts", () => {
  const queued = runBatch(builderWorld(), "u1", 1_001_000, [BUILD_PAD]);
  expect(queued.state.agents.u1!.inventory).toEqual(PAD_MATERIALS);
  expect(Object.keys(queued.state.structures)).toHaveLength(0);

  const taskId = queued.state.agents.u1!.taskQueue[0]!.taskId;
  const aborted = runBatch(queued.state, "u1", 1_002_000, [{ tool: "abort", taskId }]);
  expect(aborted.state.agents.u1!.inventory).toEqual(PAD_MATERIALS);

  const started = advanceSubticks(queued.state, 1, 1_002_000);
  expect(started.state.agents.u1!.inventory.scrap_steel ?? 0).toBe(0);
  expect(Object.values(started.state.structures).map((s) => s.status)).toEqual(["IN_PROGRESS"]);
});

test("a queued build whose materials are gone is reported and dropped", () => {
  const queued = runBatch(builderWorld(), "u1", 1_001_000, [BUILD_PAD]);
  queued.state.agents.u1!.inventory = {};
  const after = advanceSubticks(queued.state, 1, 1_002_000);
  expect(after.state.agents.u1!.taskQueue).toHaveLength(0);
  expect(Object.keys(after.state.structures)).toHaveLength(0);
});

test("a move queued behind another drives on from wherever that one ends", () => {
  const unit = makeUnit("u1", "BUILD-1", H3_CENTER);
  const toWest = runBatch(createFixtureWorld([unit]), "u1", 1_001_000, [{ tool: "navigate", targetH3: H3_WEST }]);
  const toEast = runBatch(toWest.state, "u1", 1_002_000, [{ tool: "navigate", targetH3: H3_EAST }]);
  const after = advanceSubticks(toEast.state, 40, 1_002_000);
  expect(after.state.agents.u1!.h3Index).toBe(H3_EAST);
  expect(after.state.agents.u1!.taskQueue).toHaveLength(0);
});
