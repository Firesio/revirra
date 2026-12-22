import { expect, test } from "vitest";
import {
  DEFAULT_CATALOGUE,
  FOUNDRY_REBUILD_COOLDOWN_MS,
  STRUCTURE_UPGRADE_BOMS,
  canNodeAccessStructure,
  computeHabitableStats,
  computeOperationalTerritory,
  stepKernel,
  type ActiveWorldEvent,
  type HexCell,
  type StructureInstance,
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
  makeUnit,
  runBatch,
} from "./fixtures";

const FORBIDDEN_VOCAB = /\b(game|player|turn|turns|score|level|xp|class|unlock|blueprint|quest|menu|charges)\b/i;

function makeStormEvent(): ActiveWorldEvent {
  return {
    eventId: "ev_storm",
    kind: "acid_dust_front",
    precursorAtEpochMin: 300,
    startedAtEpochMin: 350,
    endsAtEpochMin: 900,
    precursorEmitted: true,
    activeEmitted: true,
    endedEmitted: false,
    severity: 1.0,
  };
}

function makeOperationalStructure(
  state: WorldState,
  overrides: Partial<StructureInstance> & Pick<StructureInstance, "structureId" | "template" | "ownerAgentId" | "ownerNodeId" | "h3Index">,
): StructureInstance {
  const s: StructureInstance = {
    params: {},
    tier: 1,
    allowedNodes: [],
    integrityPct: 100,
    status: "OPERATIONAL",
    buildStagesTotal: 2,
    buildStagesDone: 2,
    buildProgressMin: 30,
    buildTotalMin: 30,
    materialCostPaid: {},
    locked: false,
    storedKwh: 0,
    storageInventory: {},
    settings: {},
    activeBurnFuel: null,
    seedBedSeeded: false,
    offshootProgressHours: 0,
    ...overrides,
  };
  state.structures[s.structureId] = s;
  return s;
}

test("3-tier comms: node backplane is 0 kWh, same-node only, piggyback vs throttled urgent wake", () => {
  const a1 = makeUnit("a1", "ALPHA-1", H3_WEST, "BUILDER", "node-alpha");
  const a2 = makeUnit("a2", "ALPHA-2", H3_EAST, "HAULER", "node-alpha");
  const b1 = makeUnit("b1", "BETA-1", H3_EAST, "SURVEYOR", "node-beta");
  a1.jammingUntilEpochMin = 999;
  a1.jammingRadiusKm = 50;
  const world = createFixtureWorld([a1, a2, b1], [makeStormEvent()]);
  const startBatt = world.agents.a1!.chassis.batteryKwh;

  const piggy = runBatch(world, "a1", 2_000_000, [
    { tool: "transmit", scope: "node", message: "routine status sync" },
  ]);
  expect(piggy.commandResults[0]?.ok).toBe(true);
  expect(piggy.state.agents.a1!.chassis.batteryKwh).toBe(startBatt);
  expect(piggy.state.agents.a2!.rfInboxBuffer.some((p) => p.piggybackOnly)).toBe(true);
  expect(piggy.state.agents.b1!.rfInboxBuffer.length).toBe(0);
  expect(piggy.wakes.some((w) => w.agentId === "a2")).toBe(false);

  const urg1 = runBatch(piggy.state, "a1", 2_010_000, [
    { tool: "transmit", scope: "node", urgent: true, message: "storm breach" },
  ]);
  expect(urg1.wakes.some((w) => w.agentId === "a2")).toBe(true);

  const urg2 = runBatch(urg1.state, "a1", 2_050_000, [
    { tool: "transmit", scope: "node", urgent: true, message: "too soon urgent" },
  ]);
  expect(urg2.state.agents.a2!.rfInboxBuffer.at(-1)?.piggybackOnly).toBe(true);
});

test("3-tier comms: orbital_beacon costs 0.15 kWh, prefixes transponder, enforces 120m per-node cooldown", () => {
  const a1 = makeUnit("a1", "ALPHA-1", H3_WEST, "BUILDER", "node-alpha");
  const a2 = makeUnit("a2", "ALPHA-2", H3_CENTER, "HAULER", "node-alpha");
  const b1 = makeUnit("b1", "BETA-1", H3_EAST, "SURVEYOR", "node-beta");
  const dead = makeUnit("d1", "DEAD-1", H3_NORTH, "EXTRACTOR", "node-gamma");
  dead.lifecycleState = "DESTROYED";
  const world = createFixtureWorld([a1, a2, b1, dead]);
  const startBatt = world.agents.a1!.chassis.batteryKwh;

  const tx1 = runBatch(world, "a1", 2_000_000, [
    { tool: "transmit", scope: "orbital_beacon", message: "x".repeat(300) },
  ]);
  expect(tx1.commandResults[0]?.ok).toBe(true);
  expect(tx1.state.agents.a1!.chassis.batteryKwh).toBeCloseTo(startBatt - 0.15, 5);
  const pkt = tx1.state.agents.b1!.rfInboxBuffer[0];
  expect(pkt?.channel).toBe("CH-00");
  expect(pkt?.message.startsWith("[CH-00 // NODE:node-alpha // ALPHA-1] ")).toBe(true);
  expect(pkt!.message.length).toBeLessThanOrEqual("[CH-00 // NODE:node-alpha // ALPHA-1] ".length + 240);
  expect(tx1.state.agents.d1!.rfInboxBuffer.length).toBe(0);

  const blocked = runBatch(tx1.state, "a2", 2_010_000, [
    { tool: "transmit", scope: "orbital_beacon", message: "same node retry" },
  ]);
  expect(blocked.commandResults[0]?.fault?.code).toBe("RF_COOLDOWN");

  tx1.state.clock.epochMin += 120;
  const tx2 = runBatch(tx1.state, "a2", 2_020_000, [
    { tool: "transmit", scope: "orbital_beacon", message: "cooldown elapsed" },
  ]);
  expect(tx2.commandResults[0]?.ok).toBe(true);
});

test("territory & perimeter: radii, tier boost, intrusion alert throttle, and compact exemptions", () => {
  const owner = makeUnit("o1", "OWN-1", H3_CENTER, "BUILDER", "node-a");
  const guest = makeUnit("g1", "GUEST-1", H3_WEST, "SURVEYOR", "node-b");
  const world = createFixtureWorld([owner, guest]);
  makeOperationalStructure(world, {
    structureId: "str_mast",
    template: "sensor_mast",
    ownerAgentId: "o1",
    ownerNodeId: "node-a",
    h3Index: H3_CENTER,
    tier: 1,
  });
  const terr = computeOperationalTerritory(world);
  expect(terr[H3_WEST]?.ownerNodeId).toBe("node-a");

  const t1 = stepKernel(world, { type: "SUBTICK", nowMs: 1_015_000 }, DEFAULT_CATALOGUE);
  expect(t1.events.some((e) => e.type === "PERIMETER_INTRUSION")).toBe(true);
  expect(t1.wakes.some((w) => w.agentId === "o1")).toBe(true);

  const t2 = stepKernel(t1.state, { type: "SUBTICK", nowMs: 1_030_000 }, DEFAULT_CATALOGUE);
  expect(t2.events.some((e) => e.type === "PERIMETER_INTRUSION")).toBe(false);

  const allow = runBatch(t2.state, "o1", 1_035_000, [
    { tool: "configure", structureId: "str_mast", settings: { allow_nodes: ["node-b"], grid_tag: "pact-1" } },
  ]);
  expect(allow.state.structures.str_mast?.allowedNodes).toEqual(["node-b"]);
  expect(allow.state.structures.str_mast?.gridTag).toBe("pact-1");
  allow.state.structures.str_mast!.locked = true;
  expect(canNodeAccessStructure(allow.state.agents.g1!, allow.state.structures.str_mast!)).toBe(true);
});

test("green microclimate: storm wear/purge cut, clean air solar +25%, green-adjacent condenser +50%", () => {
  const bare = makeUnit("b1", "BARE-1", H3_WEST, "BUILDER", "node-1");
  const green = makeUnit("g1", "GREEN-1", H3_EAST, "BUILDER", "node-2");
  const world = createFixtureWorld([bare, green], [makeStormEvent()]);
  world.cells[H3_EAST]!.isGreenHex = true;
  world.cells[H3_EAST]!.revivalMetrics = { soilHealth: 0.8, biomass: 0.8, airPurity: 0.85 };
  world.cells[H3_WEST]!.revivalMetrics = { soilHealth: 0.2, biomass: 0.0, airPurity: 0.4 };

  const tick = stepKernel(world, { type: "SUBTICK", nowMs: 1_015_000 }, DEFAULT_CATALOGUE);
  const bareLoss = 100 - tick.state.agents.b1!.chassis.hullPct;
  const greenLoss = 100 - tick.state.agents.g1!.chassis.hullPct;
  expect(greenLoss).toBeCloseTo(bareLoss * 0.4, 3);
  expect(tick.state.agents.g1!.chassis.batteryKwh).toBeGreaterThan(tick.state.agents.b1!.chassis.batteryKwh);

  const w2 = createFixtureWorld([makeUnit("w1", "W1", H3_CENTER, "BUILDER", "n1")]);
  makeOperationalStructure(w2, {
    structureId: "p1",
    template: "solar_pad",
    ownerAgentId: "w1",
    ownerNodeId: "n1",
    h3Index: H3_CENTER,
  });
  makeOperationalStructure(w2, {
    structureId: "c1",
    template: "water_condenser",
    ownerAgentId: "w1",
    ownerNodeId: "n1",
    h3Index: H3_CENTER,
  });
  const dryTick = stepKernel(w2, { type: "SUBTICK", nowMs: 1_015_000 }, DEFAULT_CATALOGUE);
  w2.cells[H3_EAST]!.isGreenHex = true;
  const greenAdjTick = stepKernel(w2, { type: "SUBTICK", nowMs: 1_015_000 }, DEFAULT_CATALOGUE);
  expect(greenAdjTick.state.structures.c1!.storageInventory.fresh_water ?? 0).toBeCloseTo(
    (dryTick.state.structures.c1!.storageInventory.fresh_water ?? 0) * 1.5,
    3,
  );
});

function buildEqMilestoneScenario(): WorldState {
  const u1 = makeUnit("u1", "NODEA-1", H3_CENTER, "BUILDER", "node-a");
  const u2 = makeUnit("u2", "NODEB-1", H3_EAST, "BUILDER", "node-b");
  const world = createFixtureWorld([u1, u2]);
  for (const h3 of [H3_WEST, H3_CENTER, H3_EAST]) {
    world.cells[h3]!.revivalMetrics = { soilHealth: 0.85, biomass: 0.85, airPurity: 0.85 };
    world.cells[h3]!.isGreenHex = true;
    world.cells[h3]!.revivedByNodeId = "node-a";
  }
  world.cells[H3_CENTER]!.poi = { type: "bio_vault", intactCryoCore: true, bioSamplesRemaining: 4 };
  makeOperationalStructure(world, { structureId: "r1", template: "radio_relay", ownerAgentId: "u1", ownerNodeId: "node-a", h3Index: H3_CENTER, gridTag: "corridor" });
  makeOperationalStructure(world, { structureId: "m1", template: "sensor_mast", ownerAgentId: "u1", ownerNodeId: "node-a", h3Index: H3_CENTER });
  makeOperationalStructure(world, { structureId: "d2", template: "storage_depot", ownerAgentId: "u2", ownerNodeId: "node-b", h3Index: H3_EAST, gridTag: "corridor" });
  return world;
}

test("EQA milestones: green_1, cluster_3, relay_online, vault_stabilized, joint_compact with zero tells", () => {
  const world = buildEqMilestoneScenario();
  const stats = computeHabitableStats(world);
  expect(stats.byNode["node-a"]?.largestCluster).toBe(3);

  const tick = stepKernel(world, { type: "SUBTICK", nowMs: 1_015_000 }, DEFAULT_CATALOGUE);
  const dispatches = tick.events.filter((e) => e.type === "EQA_DISPATCH");
  expect(dispatches.length).toBeGreaterThanOrEqual(5);
  for (const evt of dispatches) {
    expect(evt.summary).not.toMatch(FORBIDDEN_VOCAB);
  }
  const earned = tick.state.awardedMilestones?.["node-a"] ?? [];
  expect(earned).toEqual(
    expect.arrayContaining(["green_1", "cluster_3", "relay_online", "vault_stabilized", "joint_compact"]),
  );
  expect(tick.state.agents.u1!.uplinkQuota.dailyTurnsCap).toBeGreaterThan(75);
  expect(tick.state.cells[H3_CENTER]!.groundItems.precision_parts).toBeGreaterThan(0);
});

function buildRefitScenario(): WorldState {
  const u1 = makeUnit("u1", "ENG-1", H3_CENTER, "BUILDER", "node-a");
  u1.inventory = {
    scrap_steel: (STRUCTURE_UPGRADE_BOMS[2].scrap_steel ?? 0) + (STRUCTURE_UPGRADE_BOMS[3].scrap_steel ?? 0),
    copper: (STRUCTURE_UPGRADE_BOMS[2].copper ?? 0) + (STRUCTURE_UPGRADE_BOMS[3].copper ?? 0),
    aggregate: (STRUCTURE_UPGRADE_BOMS[2].aggregate ?? 0) + (STRUCTURE_UPGRADE_BOMS[3].aggregate ?? 0),
    precision_parts: STRUCTURE_UPGRADE_BOMS[3].precision_parts ?? 0,
  };
  u1.chassis.hullPct = 80;
  u1.chassis.batteryKwh = 6;
  const world = createFixtureWorld([u1]);
  makeOperationalStructure(world, { structureId: "sol1", template: "solar_pad", ownerAgentId: "u1", ownerNodeId: "node-a", h3Index: H3_CENTER });
  makeOperationalStructure(world, { structureId: "sh1", template: "shelter_repair_bay", ownerAgentId: "u1", ownerNodeId: "node-a", h3Index: H3_CENTER, tier: 2 });
  return world;
}

test("structure refits MK-I -> MK-II -> MK-III apply tier effects cleanly", () => {
  const world = buildRefitScenario();
  const up2 = runBatch(world, "u1", 1_001_000, [{ tool: "service", targetId: "sol1", action: "upgrade" }]);
  expect(up2.commandResults[0]?.ok).toBe(true);
  const mk2 = advanceSubticks(up2.state, 8, 1_001_000);
  expect(mk2.state.structures.sol1?.tier).toBe(2);
  expect(mk2.state.cells[H3_EAST]!.busBufferKwh).toBeGreaterThan(0);
  expect(mk2.state.agents.u1!.chassis.hullPct).toBeGreaterThan(80);
  const battBeforeIdle = mk2.state.agents.u1!.chassis.batteryKwh;
  const idleAfter = stepKernel(mk2.state, { type: "SUBTICK", nowMs: mk2.nowMs + 15_000 }, DEFAULT_CATALOGUE);
  expect(idleAfter.state.agents.u1!.chassis.batteryKwh).toBeGreaterThan(battBeforeIdle);

  const up3 = runBatch(mk2.state, "u1", mk2.nowMs + 1000, [{ tool: "service", targetId: "sol1", action: "upgrade" }]);
  const mk3 = advanceSubticks(up3.state, 8, mk2.nowMs + 1000);
  expect(mk3.state.structures.sol1?.tier).toBe(3);

  const stormWorld = createFixtureWorld([makeUnit("s1", "S1", H3_CENTER, "BUILDER", "node-a")], [makeStormEvent()]);
  makeOperationalStructure(stormWorld, { structureId: "sol_t1", template: "solar_pad", ownerAgentId: "s1", ownerNodeId: "node-a", h3Index: H3_CENTER, tier: 1 });
  const t1Storm = stepKernel(stormWorld, { type: "SUBTICK", nowMs: 1_015_000 }, DEFAULT_CATALOGUE);
  stormWorld.structures.sol_t1!.tier = 3;
  const t3Storm = stepKernel(stormWorld, { type: "SUBTICK", nowMs: 1_015_000 }, DEFAULT_CATALOGUE);
  expect(t3Storm.state.cells[H3_CENTER]!.busBufferKwh).toBeGreaterThan(t1Storm.state.cells[H3_CENTER]!.busBufferKwh * 4);
});

test("SOS beacon, HAULER tow, and 60m shelter-accelerated respawn with spawn shield", () => {
  const hauler = makeUnit("h1", "HAUL-1", H3_CENTER, "HAULER", "node-a");
  const stranded = makeUnit("s1", "LOW-1", H3_CENTER, "BUILDER", "node-a");
  stranded.chassis.batteryKwh = 0.8;
  const world = createFixtureWorld([hauler, stranded]);
  const sosTick = stepKernel(world, { type: "SUBTICK", nowMs: 1_015_000 }, DEFAULT_CATALOGUE);
  expect(sosTick.events.some((e) => e.type === "NODE_SOS_BEACON")).toBe(true);
  expect(sosTick.state.agents.h1!.rfInboxBuffer.some((p) => p.urgent && p.message.includes("[SOS]"))).toBe(true);

  const badTow = runBatch(sosTick.state, "s1", 1_020_000, [{ tool: "service", targetId: "h1", action: "tow", targetH3: H3_EAST }]);
  expect(badTow.commandResults[0]?.ok).toBe(false);

  const tow = runBatch(sosTick.state, "h1", 1_020_000, [{ tool: "service", targetId: "s1", action: "tow", targetH3: H3_EAST }]);
  expect(tow.commandResults[0]?.ok).toBe(true);
  const towed = advanceSubticks(tow.state, 12, 1_020_000);
  expect(towed.state.agents.h1!.h3Index).toBe(H3_EAST);
  expect(towed.state.agents.s1!.h3Index).toBe(H3_EAST);

  const deathWorld = createFixtureWorld([makeUnit("d1", "DIE-1", H3_WEST, "BUILDER", "node-a")], [makeStormEvent()]);
  deathWorld.agents.d1!.chassis.hullPct = 0.01;
  makeOperationalStructure(deathWorld, {
    structureId: "sh3",
    template: "shelter_repair_bay",
    ownerAgentId: "d1",
    ownerNodeId: "node-a",
    h3Index: H3_EAST,
    tier: 3,
  });
  const wrecked = stepKernel(deathWorld, { type: "SUBTICK", nowMs: 2_000_000 }, DEFAULT_CATALOGUE);
  const tmr = wrecked.state.timers.find((t) => t.kind === "FOUNDRY_REBUILD");
  expect(tmr?.dueRealMs).toBe(2_000_000 + Math.round(FOUNDRY_REBUILD_COOLDOWN_MS * 0.4));
  const reborn = stepKernel(wrecked.state, { type: "SUBTICK", nowMs: tmr!.dueRealMs + 1000 }, DEFAULT_CATALOGUE);
  expect(reborn.state.agents.d1!.h3Index).toBe(H3_EAST);
  expect((reborn.state.agents.d1!.spawnShieldUntilEpochMin ?? 0)).toBeGreaterThan(reborn.state.clock.epochMin);
});

test("tier-2 soil_neutralizer and seed_bed splash 25% effect to eligible neighbors", () => {
  const u1 = makeUnit("u1", "BIO-1", H3_CENTER, "BUILDER", "node-a");
  const cells: HexCell[] = [
    makeCell(H3_CENTER, { neighbors: [H3_EAST], revivalMetrics: { soilHealth: 0.55, biomass: 0.1, airPurity: 0.7 }, groundItems: { neutralizer_chem: 50, fresh_water: 50, bio_sample: 2 } }),
    makeCell(H3_EAST, { neighbors: [H3_CENTER], revivalMetrics: { soilHealth: 0.55, biomass: 0.1, airPurity: 0.7 } }),
  ];
  const world = createFixtureWorld([u1]);
  world.cells = { [H3_CENTER]: cells[0]!, [H3_EAST]: cells[1]! };
  makeOperationalStructure(world, { structureId: "sol", template: "solar_pad", ownerAgentId: "u1", ownerNodeId: "node-a", h3Index: H3_CENTER });
  makeOperationalStructure(world, { structureId: "sn", template: "soil_neutralizer", ownerAgentId: "u1", ownerNodeId: "node-a", h3Index: H3_CENTER, tier: 2 });
  makeOperationalStructure(world, { structureId: "sb", template: "seed_bed", ownerAgentId: "u1", ownerNodeId: "node-a", h3Index: H3_CENTER, tier: 2 });

  const tick = stepKernel(world, { type: "SUBTICK", nowMs: 1_015_000 }, DEFAULT_CATALOGUE);
  expect(tick.state.cells[H3_EAST]!.revivalMetrics.soilHealth).toBeGreaterThan(0.55);
  expect(tick.state.cells[H3_EAST]!.revivalMetrics.biomass).toBeGreaterThan(0.1);
});
