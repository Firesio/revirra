import { expect, test } from "vitest";
import { type ActiveWorldEvent } from "../src/index";
import {
  H3_CENTER,
  OVERHEAD,
  H3_EAST,
  H3_WEST,
  advanceSubticks,
  createFixtureWorld,
  makeUnit,
  runBatch,
} from "./fixtures";

function buildStormScenario() {
  const u1 = makeUnit("u1", "UPWIND-01", H3_CENTER, "BUILDER");
  u1.inventory = { scrap_steel: 100, copper: 40, carbon_slag: 100 };
  const storm: ActiveWorldEvent = {
    eventId: "ev_storm",
    kind: "acid_dust_front",
    precursorAtEpochMin: 300,
    startedAtEpochMin: 350,
    endsAtEpochMin: 900,
    precursorEmitted: true,
    activeEmitted: true,
    endedEmitted: false,
    warnedUnitIds: [],
    area: OVERHEAD,
  };
  const state = createFixtureWorld([u1], [storm]);
  for (const h3 of [H3_EAST, H3_WEST]) {
    state.cells[h3]!.revivalMetrics = { soilHealth: 0.75, biomass: 0.65, airPurity: 0.6 };
    state.cells[h3]!.isGreenHex = true;
  }
  state.cells[H3_CENTER]!.groundItems = { carbon_slag: 120 };
  return state;
}

test("Dilemma 1 & 4: Slag Burner powers storm grid while 3x downwind plume regresses Green Hex", () => {
  let state = buildStormScenario();
  state = runBatch(state, "u1", 1_001_000, [{ tool: "build", template: "slag_burner" }]).state;
  state = advanceSubticks(state, 50).state;

  const eastAir = state.cells[H3_EAST]!.revivalMetrics.airPurity;
  const westAir = state.cells[H3_WEST]!.revivalMetrics.airPurity;
  expect(eastAir).toBeLessThan(westAir);
  expect(state.cells[H3_EAST]!.isGreenHex).toBe(false);
  expect(state.cells[H3_CENTER]!.busBufferKwh).toBeGreaterThan(0);
});

test("Dilemma 2: strip extraction dumps tailings that wash downhill during Acid Monsoon", () => {
  const u1 = makeUnit("u1", "DIGGER-01", H3_WEST, "EXTRACTOR");
  const monsoon: ActiveWorldEvent = {
    eventId: "ev_monsoon",
    kind: "acid_monsoon",
    precursorAtEpochMin: 360,
    startedAtEpochMin: 390,
    endsAtEpochMin: 800,
    precursorEmitted: true,
    activeEmitted: false,
    endedEmitted: false,
    warnedUnitIds: [],
    area: OVERHEAD,
  };
  let state = createFixtureWorld([u1], [monsoon]);
  const initialCenterSoil = state.cells[H3_CENTER]!.revivalMetrics.soilHealth;

  state = runBatch(state, "u1", 1_001_000, [
    { tool: "extract", material: "scrap_steel", targetKg: 20, mode: "strip" },
  ]).state;
  state = advanceSubticks(state, 35).state;

  expect(state.cells[H3_WEST]!.revivalMetrics.soilHealth).toBeLessThan(0.25);
  expect(state.cells[H3_CENTER]!.tailingsLoad).toBeGreaterThan(0);
  expect(state.cells[H3_CENTER]!.revivalMetrics.soilHealth).toBeLessThan(initialCenterSoil);
});

test("Dilemma 3: Bio-Vault cryo-core salvage requires confirmation, saves battery, and leaves forensic mark", () => {
  const u1 = makeUnit("u1", "STRANDED-01", H3_CENTER, "EXTRACTOR");
  const u2 = makeUnit("u2", "WITNESS-02", H3_CENTER, "SURVEYOR");
  u1.chassis.batteryKwh = 0.7;
  const initial = createFixtureWorld([u1, u2]);
  initial.cells[H3_CENTER]!.poi = {
    type: "bio_vault",
    intactCryoCore: true,
    bioSamplesRemaining: 6,
  };

  const unconfirmed = runBatch(initial, "u1", 1_001_000, [
    { tool: "engage", verb: "salvage", targetId: "vault_cryo_core" },
  ]);
  expect(unconfirmed.commandResults[0]?.fault?.code).toBe("CONFIRMATION_REQUIRED");

  const confirmed = runBatch(unconfirmed.state, "u1", 1_002_000, [
    { tool: "engage", verb: "salvage", targetId: "vault_cryo_core", confirmIrreversible: true },
  ]);
  const done = advanceSubticks(confirmed.state, 8, 1_002_000);
  expect(done.state.agents.u1!.chassis.batteryKwh).toBeGreaterThan(4.5);
  expect(done.state.agents.u1!.inventory.precision_parts).toBe(1);
  expect(done.state.cells[H3_CENTER]!.poi?.intactCryoCore).toBe(false);
  expect(done.state.cells[H3_CENTER]!.poi?.necroticSamples).toBe(6);

  const insp = runBatch(done.state, "u2", done.nowMs + 1000, [
    { tool: "inspect", targetId: "bio_vault" },
  ]);
  expect(insp.commandResults[0]?.summary).toContain("CRYO-BUS STRIPPED");
  expect(insp.commandResults[0]?.summary).toContain("6 SAMPLES NECROTIC");
});
