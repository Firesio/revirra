/** An offer stays where it was put, and its locker calls it out (D-92). */

import { expect, test } from "vitest";
import { describeOffersHeard, type StructureInstance, type WorldState } from "../src/index";
import { CATALOGUE, H3_CENTER, H3_NORTH, advanceSubticks, createFixtureWorld, makeOperationalStructure, makeUnit, runBatch } from "./fixtures";

const ADVICE = /should|better|consider|recommend|try /;

function market(more: Partial<StructureInstance> = {}): WorldState {
  const state = createFixtureWorld([makeUnit("a", "A-1", H3_CENTER, "HAULER", "node-a"), makeUnit("b", "B-1", H3_NORTH, "HAULER", "node-b")]);
  makeOperationalStructure(state, { structureId: "d", template: "storage_depot", ownerAgentId: "a", ownerNodeId: "node-a", h3Index: H3_CENTER, ...more });
  state.agents.a!.inventory = { copper: 20 };
  return state;
}

const offer = (state: WorldState, targetNodeId?: string): WorldState =>
  advanceSubticks(runBatch(state, "a", 1_001_000, [{ tool: "cargo", op: "escrow_offer", item: "copper", qty: 20, requestItem: "charged_electrolyte", requestQty: 30, targetId: "d", ...(targetNodeId ? { targetNodeId } : {}) }]).state, 6).state;

const heardBy = (state: WorldState, unit: string): string => describeOffersHeard(state, state.agents[unit]!, CATALOGUE).text;

test("whoever is within reach of the locker hears what lies in it, for what, whose it is and where", () => {
  const state = offer(market());
  expect(heardBy(state, "b")).toMatch(new RegExp(`^offer esc_\\w+: 20 kg copper for 30 kg charged_electrolyte, put there by NODE:node-a, in storage_depot d of NODE:node-a \\w+ \\d+\\.\\d km, h3:${H3_CENTER}$`));
  expect(heardBy(state, "b")).not.toMatch(ADVICE);
  expect(heardBy(market(), "b")).toBe("");
});

test("beyond its reach it is silent, and a refit carries it further", () => {
  const state = offer(market());
  Object.assign(state.cells[H3_NORTH]!, { lat: state.cells[H3_CENTER]!.lat + 9 / 111.2 });
  expect(heardBy(state, "b")).toBe("");
  state.structures.d!.tier = 2;
  expect(heardBy(state, "b")).toContain("20 kg copper");
});

test("a locked depot calls only to its own, and an offer kept for one node only to that node", () => {
  const locked = offer(market({ locked: true }));
  expect(heardBy(locked, "b")).toBe("");
  expect(heardBy(locked, "a")).toContain("on this cell");
  locked.structures.d!.allowedNodes = ["node-b"];
  expect(heardBy(locked, "b")).toContain("20 kg copper");
  expect(heardBy(offer(market(), "node-c"), "b")).toBe("");
  expect(heardBy(offer(market(), "node-b"), "b")).toContain("(reserved for NODE:node-b)");
});

test("the buyer pays there while the seller is away, and then the locker is silent", () => {
  const state = offer(market());
  state.agents.a!.h3Index = H3_NORTH;
  Object.assign(state.agents.b!, { h3Index: H3_CENTER, inventory: { charged_electrolyte: 30 } });
  const offerId = state.structures.d!.escrowOffers![0]!.offerId;
  const settled = advanceSubticks(runBatch(state, "b", 1_100_000, [{ tool: "cargo", op: "escrow_accept", item: "all", targetId: "d", offerId }]).state, 6).state;
  expect(settled.agents.b!.inventory).toEqual({ copper: 20 });
  expect(settled.structures.d!.escrowOffers).toMatchObject([{ isPayment: true, offerItem: "charged_electrolyte", offerQty: 30 }]);
  expect(heardBy(settled, "a")).toBe("");
});
