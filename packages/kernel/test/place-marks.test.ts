/** What is said about a place stays on the charts of those who heard it (D-68). */

import { expect, test } from "vitest";
import { marksKnownTo, type ToolCallInput, type WorldState } from "../src/index";
import { CATALOGUE, H3_CENTER, H3_EAST, H3_WEST, advanceSubticks, createFixtureWorld, makeUnit, runBatch } from "./fixtures";

function crowd(): WorldState {
  return createFixtureWorld([
    makeUnit("a1", "ALPHA-1", H3_CENTER, "SURVEYOR", "node-a"), makeUnit("a2", "ALPHA-2", H3_CENTER, "HAULER", "node-a"),
    makeUnit("b1", "BRAVO-1", H3_CENTER, "BUILDER", "node-b"),
  ]);
}

function say(world: WorldState, message: string, scope: "local" | "node", cells: string[], unit = "a1"): WorldState {
  const call: ToolCallInput = { tool: "transmit", message, scope, shareH3: cells };
  const res = runBatch(world, unit, 1_001_000, [call]);
  expect(res.commandResults[0]?.fault?.message ?? "accepted").toBe("accepted");
  return res.state;
}

const read = (world: WorldState, unit: string): string[] => marksKnownTo(world, world.agents[unit]!).map((m) => `${m.byCallsign} ${m.h3Index} ${m.text}`);

test("a place named on the node's channel is marked for the node alone", () => {
  const world = say(crowd(), "copper here", "node", [H3_EAST]);
  expect(read(world, "a2")).toEqual([`ALPHA-1 ${H3_EAST} copper here`]);
  expect(read(world, "b1")).toEqual([]);
  expect(read(world, "a1"), "nobody is told what it said itself").toEqual([]);
});

test("a place named in the open is marked for every node that heard it, and only a true hearer", () => {
  const world = crowd();
  world.agents.b1!.h3Index = "88283082ffffff0";
  expect(read(say(world, "clean water", "local", [H3_WEST]), "b1")).toEqual([]);
  expect(read(say(crowd(), "clean water", "local", [H3_WEST]), "b1")).toEqual([`ALPHA-1 ${H3_WEST} clean water`]);
});

test("a later word about a place replaces the earlier one, but not what the own node was told", () => {
  let world = say(crowd(), "rich copper", "node", [H3_EAST]);
  world = say(world, "nothing here", "local", [H3_EAST]);
  world = say(world, "poisoned", "local", [H3_EAST]);
  expect(read(world, "b1")).toEqual([`ALPHA-1 ${H3_EAST} poisoned`]);
  expect(Object.values(world.marks).map((m) => m.text).sort()).toEqual(["poisoned", "rich copper"]);
});

test("words without a place mark nothing, and marks fade like traces", () => {
  expect(say(crowd(), "hello", "local", []).marks).toEqual({});
  const world = say(crowd(), "copper here", "node", [H3_EAST]);
  world.marks = Object.fromEntries(Object.entries(world.marks).map(([id, m]) => [id, { ...m, epochMin: m.epochMin - CATALOGUE.wear.traceLastsHours * 60 - 60 }]));
  expect(advanceSubticks(world, 25).state.marks).toEqual({});
});
