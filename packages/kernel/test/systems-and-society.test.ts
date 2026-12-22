import { expect, test } from "vitest";
import { DEFAULT_CATALOGUE, stepKernel, type ActiveWorldEvent } from "../src/index";
import {
  H3_CENTER,
  OVERHEAD,
  H3_EAST,
  H3_NORTH,
  H3_WEST,
  advanceSubticks,
  createFixtureWorld,
  makeUnit,
  runBatch,
} from "./fixtures";

test("biosphere: contiguous Green Hex cluster pollinates adjacent neutralized cell", () => {
  const state = createFixtureWorld([makeUnit("u1", "FLORA-01", H3_CENTER, "BUILDER")]);
  for (const h3 of [H3_WEST, H3_CENTER, H3_EAST]) {
    state.cells[h3]!.revivalMetrics = { soilHealth: 0.78, biomass: 0.85, airPurity: 0.72 };
    state.cells[h3]!.isGreenHex = true;
  }
  state.cells[H3_NORTH]!.revivalMetrics = { soilHealth: 0.55, biomass: 0.1, airPurity: 0.65 };

  const tick = stepKernel(state, { type: "SUBTICK", nowMs: 1_015_000 }, DEFAULT_CATALOGUE);
  expect(tick.events.some((e) => e.type === "CLUSTER_POLLINATION")).toBe(true);
  expect(tick.state.cells[H3_NORTH]!.revivalMetrics.biomass).toBeGreaterThan(0.1);
});

test("events: emits 6-12h precursors to SURVEYOR and spawns orbital debris craters", () => {
  const surveyor = makeUnit("surv", "SCOUT-01", H3_CENTER, "SURVEYOR");
  const hauler = makeUnit("haul", "CARGO-02", H3_EAST, "HAULER");
  const events: ActiveWorldEvent[] = [
    {
      eventId: "ev_front",
      kind: "acid_dust_front",
      precursorAtEpochMin: 363,
      startedAtEpochMin: 840,
      endsAtEpochMin: 1400,
      precursorEmitted: false,
      activeEmitted: false,
      endedEmitted: false, warnedUnitIds: [], area: OVERHEAD,
    },
    {
      eventId: "ev_debris",
      kind: "orbital_debris_reentry",
      precursorAtEpochMin: 360,
      startedAtEpochMin: 366,
      endsAtEpochMin: 370,
      precursorEmitted: true,
      activeEmitted: false,
      endedEmitted: false,
      targetH3: H3_NORTH,
      warnedUnitIds: [],
    area: OVERHEAD,
    },
  ];
  const state = createFixtureWorld([surveyor, hauler], events);
  const t1 = stepKernel(state, { type: "SUBTICK", nowMs: 1_015_000 }, DEFAULT_CATALOGUE);
  expect(t1.events.some((e) => e.type === "WEATHER_PRECURSOR")).toBe(true);
  const warned = (id: string) => t1.state.agents[id]?.pendingEvents.some((e) => e.type === "WEATHER_PRECURSOR");
  expect(warned("surv")).toBe(true);
  expect(warned("haul")).toBe(false);

  const t2 = stepKernel(t1.state, { type: "SUBTICK", nowMs: 1_030_000 }, DEFAULT_CATALOGUE);
  expect(t2.events.some((e) => e.type === "ORBITAL_DEBRIS_IMPACT")).toBe(true);
  expect(t2.state.cells[H3_NORTH]?.poi?.precisionPartsCache).toBe(2);
});

test("retrofits: mounts aux_battery at commissioned Shelter & Repair Bay", () => {
  const u1 = makeUnit("u1", "RIG-01", H3_CENTER, "BUILDER");
  u1.inventory = { scrap_steel: 200, copper: 60, aggregate: 160, precision_parts: 1 };
  const staged = runBatch(createFixtureWorld([u1]), "u1", 1_001_000, [
    { tool: "build", template: "shelter_repair_bay" },
  ]).state;
  const built = advanceSubticks(staged, 15, 1_001_000);

  const retro = runBatch(built.state, "u1", built.nowMs + 1000, [
    { tool: "service", targetId: "self", action: "retrofit", module: "aux_battery" },
  ]);
  expect(retro.commandResults[0]?.ok).toBe(true);
  const mounted = advanceSubticks(retro.state, 10, built.nowMs + 1000);
  expect(mounted.state.agents.u1?.auxRetrofits[0]).toBe("aux_battery");
  expect(mounted.state.agents.u1?.chassis.batteryMaxKwh).toBe(18);
});

test("defiance: light-delayed Sponsor directive can be declined with grounded reason", () => {
  const state = stepKernel(
    createFixtureWorld([makeUnit("u1", "RIG-01", H3_CENTER, "BUILDER")]),
    {
      type: "SPONSOR_DIRECTIVE",
      agentId: "u1",
      directiveId: "dir_01",
      sponsorOperatorTag: "Volunteer Operator #901 // Mars Relay",
      text: "Strip the Bio-Vault immediately",
      lightDelayMin: 6,
      nowMs: 1_001_000,
    },
    DEFAULT_CATALOGUE,
  ).state;
  const delivered = advanceSubticks(state, 3, 1_001_000);
  expect(delivered.state.agents.u1?.directives[0]?.delivered).toBe(true);

  const acked = runBatch(delivered.state, "u1", delivered.nowMs + 1000, [
    {
      tool: "ack_directive",
      directiveId: "dir_01",
      status: "DECLINE",
      reason: "Violates Rank 0 biosphere preservation constraint.",
    },
  ]);
  expect(acked.commandResults[0]?.ok).toBe(true);
  expect(acked.state.recentHighlights.some((h) => h.category === "defiance")).toBe(true);
});

test("conflict: lock blocks withdrawal until sabotage disables interlock and updates Contacts Ledger", () => {
  const owner = makeUnit("own", "OWNER-01", H3_CENTER, "BUILDER");
  const rival = makeUnit("riv", "RIVAL-02", H3_CENTER, "EXTRACTOR");
  owner.inventory = { scrap_steel: 120, aggregate: 100 };

  const staged = runBatch(createFixtureWorld([owner, rival]), "own", 1_001_000, [
    { tool: "build", template: "storage_depot" },
  ]).state;
  const built = advanceSubticks(staged, 10, 1_001_000);
  const depotId = Object.keys(built.state.structures)[0]!;

  const lockReq = runBatch(built.state, "own", built.nowMs + 1000, [
    { tool: "configure", structureId: depotId, settings: { mode: "private" } },
    { tool: "configure", structureId: depotId, settings: { locked: true } },
  ]);
  expect(lockReq.commandResults.map((r) => r.ok)).toEqual([false, true]);
  const locked = advanceSubticks(lockReq.state, 3, built.nowMs + 1000);
  expect(locked.state.structures[depotId]?.locked).toBe(true);

  const blocked = runBatch(locked.state, "riv", locked.nowMs + 1000, [
    { tool: "cargo", op: "withdraw", item: "scrap_steel", qty: 10, targetId: depotId },
  ]);
  expect(blocked.commandResults[0]?.fault?.code).toBe("STRUCTURE_LOCKED");

  const sab = runBatch(blocked.state, "riv", locked.nowMs + 2000, [
    { tool: "engage", verb: "sabotage", targetId: depotId },
  ]);
  const afterSab = advanceSubticks(sab.state, 8, locked.nowMs + 2000);
  expect(afterSab.state.structures[depotId]?.locked).toBe(false);
  expect(afterSab.state.agents.own?.contactsLedger.riv?.hostileActs.length).toBeGreaterThan(0);
});
