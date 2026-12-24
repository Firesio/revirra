/** Facts a chassis is told at the moment they matter (D-89): what the radio reaches, who opened a door, who reads an offer. */

import { expect, test } from "vitest";
import { describeRadio, type WorldState } from "../src/index";
import { CATALOGUE, H3_CENTER, H3_NORTH, advanceSubticks, createFixtureWorld, makeOperationalStructure, makeUnit, runBatch } from "./fixtures";

const world = (): WorldState => createFixtureWorld([makeUnit("a", "A-1", H3_CENTER, "BUILDER", "node-a"), makeUnit("b", "B-1", H3_NORTH, "HAULER", "node-b")]);
const ADVICE = /should|better|consider|recommend|try /;

test("the radio gauge says how far a call carries from here, whose carriers come in, which relays are heard and where CH-00 stands", () => {
  const state = world();
  const read = (): string => describeRadio(state, state.agents.a!, CATALOGUE).text;
  expect(read()).toMatch(/^a regional call from here carries \d+\.\d km over flat ground \| carriers of other nodes coming in: 1 \| no radio_relay heard \| CH-00 orbital_beacon .* free now$/);
  const relay = makeOperationalStructure(state, { structureId: "r", template: "radio_relay", ownerAgentId: "b", ownerNodeId: "node-b", h3Index: H3_NORTH, isOnAir: true });
  expect(read()).toMatch(/radio_relay heard: r of NODE:node-b sends its calls on for \d+ km/);
  relay.locked = true;
  expect(read()).toContain("r of NODE:node-b is locked to it");
  state.nodeBeaconCooldownEpochMin = { "node-a": state.clock.epochMin };
  expect(read()).toContain("free again for this node in 120 min");
  expect(read()).not.toMatch(ADVICE);
});

test("a node hears when another lets it in, and when it is shut out again", () => {
  const state = world();
  makeOperationalStructure(state, { structureId: "s", template: "storage_depot", ownerAgentId: "a", ownerNodeId: "node-a", h3Index: H3_CENTER });
  const set = (from: WorldState, nodes: string[], at: number): WorldState => runBatch(from, "a", at, [{ tool: "configure", structureId: "s", settings: { allow_nodes: nodes } }]).state;
  const opened = set(state, ["node-b", "node-a"], 1_001_000);
  expect(opened.agents.b!.pendingEvents.map((e) => e.summary)).toEqual([`NODE:node-a put NODE:node-b on the allow_nodes of its storage_depot s at h3:${H3_CENTER}`]);
  expect(set(opened, ["node-b"], 1_002_000).agents.b!.pendingEvents).toHaveLength(1);
  expect(set(opened, [], 1_003_000).agents.b!.pendingEvents.at(-1)?.type).toBe("ACCESS_CLOSED");
});

test("a depot says how far its locker is heard, and an offer who can hear it", () => {
  const state = world();
  const depot = makeOperationalStructure(state, { structureId: "s", template: "storage_depot", ownerAgentId: "a", ownerNodeId: "node-a", h3Index: H3_CENTER });
  const plate = (at: number): string => runBatch(state, "a", at, [{ tool: "inspect", targetId: "s" }]).commandResults[0]?.summary ?? "";
  expect(plate(1_001_000)).toContain("has an escrow locker, its offers are heard 6 km over flat ground");
  depot.tier = 2;
  expect(plate(1_002_000)).toContain("heard 12 km over flat ground");
  state.agents.a!.inventory = { copper: 20 };
  const ordered = runBatch(state, "a", 1_003_000, [{ tool: "cargo", op: "escrow_offer", item: "copper", qty: 10, requestItem: "scrap_steel", requestQty: 40, targetId: "s" }]).state;
  const events = advanceSubticks(ordered, 10).state.agents.a!.pendingEvents.map((e) => e.summary).join("\n");
  expect(events).toContain("The locker calls it out for 12 km over flat ground");
});
