import { CATALOGUE } from "@revirra/catalogue";
import { expect, test } from "vitest";
import {
  destroyChassisToWreck,
  stepKernel,
  type DomainEvent,
  type WorldState,
} from "../src/index";
import {
  H3_CENTER,
  H3_EAST,
  H3_NORTH,
  H3_WEST,
  advanceSubticks,
  createFixtureWorld,
  makeCell,
  makeOperationalStructure,
  makeUnit,
  runBatch,
} from "./fixtures";

const FORBIDDEN_VOCAB = /\b(game|player|turn|turns|score|level|xp|class|unlock|blueprint|quest|menu|charges)\b/i;

function buildEscrowWorld(depotTier: 1 | 2 | 3): WorldState {
  const seller = makeUnit("sel", "SELL-1", H3_CENTER, "HAULER", "node-a");
  const buyer = makeUnit("buy", "BUY-1", H3_CENTER, "HAULER", "node-b");
  const rival = makeUnit("riv", "RIV-1", H3_CENTER, "HAULER", "node-c");
  seller.inventory = { copper: 30 };
  buyer.inventory = { scrap_steel: 50 };
  rival.inventory = { scrap_steel: 50 };
  const world = createFixtureWorld([seller, buyer, rival]);
  makeOperationalStructure(world, {
    structureId: "dep1",
    template: "storage_depot",
    ownerAgentId: "sel",
    ownerNodeId: "node-a",
    h3Index: H3_CENTER,
    tier: depotTier,
  });
  return world;
}

function offerAndSettle(world: WorldState): { state: WorldState; nowMs: number; offerId: string } {
  const offered = runBatch(world, "sel", 1_001_000, [
    {
      tool: "cargo",
      op: "escrow_offer",
      item: "copper",
      qty: 20,
      targetId: "dep1",
      requestItem: "scrap_steel",
      requestQty: 10,
      targetNodeId: "node-b",
    },
  ]);
  expect(offered.commandResults[0]?.ok).toBe(true);
  const listed = advanceSubticks(offered.state, 4, 1_001_000);
  const offerId = listed.state.structures.dep1?.escrowOffers?.[0]?.offerId ?? "";
  return { state: listed.state, nowMs: listed.nowMs, offerId };
}

test("escrow: offer locks goods, node-gated accept swaps atomically, cancel refunds", () => {
  const listed = offerAndSettle(buildEscrowWorld(2));
  expect(listed.offerId).not.toBe("");
  expect(listed.state.agents.sel!.inventory.copper).toBe(10);
  expect(listed.state.structures.dep1!.escrowOffers?.[0]?.offerQty).toBe(20);

  const wrongNode = runBatch(listed.state, "riv", listed.nowMs + 1000, [
    { tool: "cargo", op: "escrow_accept", item: "all", targetId: "dep1", offerId: listed.offerId },
  ]);
  expect(wrongNode.commandResults[0]?.ok).toBe(false);

  const accepted = runBatch(listed.state, "buy", listed.nowMs + 2000, [
    { tool: "cargo", op: "escrow_accept", item: "all", targetId: "dep1", offerId: listed.offerId },
  ]);
  expect(accepted.commandResults[0]?.ok).toBe(true);
  const settled = advanceSubticks(accepted.state, 4, listed.nowMs + 2000);
  expect(settled.state.agents.buy!.inventory.copper).toBe(20);
  expect(settled.state.agents.buy!.inventory.scrap_steel).toBe(40);
  expect(settled.state.agents.sel!.inventory.scrap_steel).toBe(10);
  expect(settled.state.structures.dep1!.escrowOffers).toEqual([]);

  const again = offerAndSettle(buildEscrowWorld(3));
  const cancel = runBatch(again.state, "sel", again.nowMs + 1000, [
    { tool: "cargo", op: "escrow_cancel", item: "all", targetId: "dep1", offerId: again.offerId },
  ]);
  const refunded = advanceSubticks(cancel.state, 4, again.nowMs + 1000);
  expect(refunded.state.agents.sel!.inventory.copper).toBe(30);
  expect(refunded.state.structures.dep1!.escrowOffers).toEqual([]);
});

test("escrow: a worn-out depot and absent materials are rejected cleanly", () => {
  const worn = buildEscrowWorld(1);
  worn.structures.dep1!.status = "FAULTED";
  const refused = runBatch(worn, "sel", 1_001_000, [
    { tool: "cargo", op: "escrow_offer", item: "copper", qty: 5, targetId: "dep1", requestItem: "scrap_steel", requestQty: 1 },
  ]);
  expect(refused.commandResults[0]?.ok).toBe(false);
  expect(refused.commandResults[0]?.fault?.message).toContain("it is FAULTED");

  const short = runBatch(buildEscrowWorld(2), "sel", 1_001_000, [
    { tool: "cargo", op: "escrow_offer", item: "copper", qty: 99, targetId: "dep1", requestItem: "scrap_steel", requestQty: 1 },
  ]);
  expect(short.commandResults[0]?.fault?.code).toBe("BOM_SHORTFALL");
});

function buildWreckWorld(salvagerNode: string): { state: WorldState; wreckId: string; dueMs: number } {
  const dead = makeUnit("dead", "DEAD-1", H3_CENTER, "BUILDER", "node-a");
  const salvager = makeUnit("salv", "SALV-1", H3_CENTER, "EXTRACTOR", salvagerNode);
  const world = createFixtureWorld([dead, salvager]);
  const events: DomainEvent[] = [];
  destroyChassisToWreck(world, world.agents.dead!, 1_000_000, events);
  const timer = world.timers.find((t) => t.kind === "FOUNDRY_REBUILD");
  return { state: world, wreckId: Object.keys(world.wrecks)[0] ?? "", dueMs: timer?.dueRealMs ?? 0 };
}

function salvageUntilDone(world: WorldState, wreckId: string): { state: WorldState; accelerated: boolean } {
  let state = runBatch(world, "salv", 1_001_000, [
    { tool: "engage", verb: "salvage", targetId: wreckId },
  ]).state;
  let nowMs = 1_001_000;
  for (let i = 0; i < 10; i += 1) {
    nowMs += 15_000;
    const res = stepKernel(state, { type: "SUBTICK", nowMs }, CATALOGUE);
    state = res.state;
    if (res.events.some((e) => e.type === "FOUNDRY_FAB_ACCELERATED")) {
      return { state, accelerated: true };
    }
  }
  return { state, accelerated: false };
}

test("wreck recovery: own-node salvage halves remaining rebuild timer, foreign node does not", () => {
  const own = buildWreckWorld("node-a");
  const ownDone = salvageUntilDone(own.state, own.wreckId);
  expect(ownDone.accelerated).toBe(true);
  const ownTimer = ownDone.state.timers.find((t) => t.kind === "FOUNDRY_REBUILD");
  const now = ownDone.state.clock.realTimeMs;
  expect(Math.abs((ownTimer!.dueRealMs - now) - (own.dueMs - now) / 2)).toBeLessThanOrEqual(1);

  const foreign = buildWreckWorld("node-z");
  const foreignDone = salvageUntilDone(foreign.state, foreign.wreckId);
  expect(foreignDone.accelerated).toBe(false);
  expect(foreignDone.state.timers.find((t) => t.kind === "FOUNDRY_REBUILD")?.dueRealMs).toBe(foreign.dueMs);
  expect(Object.keys(foreignDone.state.wrecks)).toHaveLength(0);
});

test("transmit shareH3: valid capped cells ride on packets and RF_TRANSMITTED event data", () => {
  const sender = makeUnit("a1", "ALPHA-1", H3_WEST, "SURVEYOR", "node-a");
  const peer = makeUnit("b1", "BETA-1", H3_EAST, "BUILDER", "node-b");
  const mate = makeUnit("a2", "ALPHA-2", H3_EAST, "BUILDER", "node-a");
  const world = createFixtureWorld([sender, peer, mate]);
  const extras = ["x0", "x1", "x2", "x3", "x4", "x5"];
  for (const id of extras) {
    world.cells[id] = makeCell(id);
  }

  const shared = [H3_NORTH, "bogus", H3_NORTH, ...extras, H3_CENTER];
  const vhf = runBatch(world, "a1", 2_000_000, [
    { tool: "transmit", scope: "regional", channel: "public", message: "mapped corridor", shareH3: shared },
  ]);
  const pkt = vhf.state.agents.b1!.rfInboxBuffer[0];
  expect(pkt?.sharedH3).toEqual([H3_NORTH, ...extras.slice(0, 5)]);
  const evt = vhf.events.find((e) => e.type === "RF_TRANSMITTED");
  expect(evt?.data?.["sharedH3"]).toEqual([H3_NORTH, ...extras.slice(0, 5)]);
  expect(evt?.data?.["recipientIds"]).toEqual(expect.arrayContaining(["b1", "a2"]));
  expect(evt?.summary).not.toMatch(FORBIDDEN_VOCAB);

  const plain = runBatch(world, "a1", 2_000_000, [
    { tool: "transmit", scope: "node", message: "no coordinates" },
  ]);
  expect(plain.state.agents.a2!.rfInboxBuffer[0]?.sharedH3).toBeUndefined();
  const node = runBatch(world, "a1", 2_000_000, [
    { tool: "transmit", scope: "node", message: "survey cells", shareH3: [H3_CENTER] },
  ]);
  expect(node.state.agents.a2!.rfInboxBuffer[0]?.sharedH3).toEqual([H3_CENTER]);
  expect(node.state.agents.b1!.rfInboxBuffer).toHaveLength(0);
});
