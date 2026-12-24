/** A radio relay sends on what it hears, for everybody it is not locked against (D-82); height carries a signal, and a relay remembers a day (D-86). */

import { expect, test } from "vitest";
import type { StructureInstance, WorldState } from "../src/index";
import { H3_CENTER, H3_EAST, H3_NORTH, H3_WEST, OVERHEAD, advanceSubticks, createFixtureWorld, makeOperationalStructure, makeUnit, runBatch } from "./fixtures";

const KM_PER_DEG_LAT = 111.2;

/** The sender in the south, a relay 5 km north of it, a second one 35 km, the listener 60 km. */
function world(): WorldState {
  const state = createFixtureWorld([makeUnit("own", "OWN-1", H3_CENTER, "BUILDER", "node-a"), makeUnit("far", "FAR-1", H3_EAST, "HAULER", "node-b")]);
  const south = state.cells[H3_CENTER]!;
  for (const [h3, km] of [[H3_WEST, 5], [H3_NORTH, 35], [H3_EAST, 60]] as const) Object.assign(state.cells[h3]!, { lat: south.lat + km / KM_PER_DEG_LAT, lon: south.lon });
  Object.assign(south, { neighbors: [] });
  return state;
}

const relay = (state: WorldState, id: string, h3Index: string, overrides: Partial<StructureInstance> = {}): StructureInstance =>
  makeOperationalStructure(state, { structureId: id, template: "radio_relay", ownerAgentId: "x", ownerNodeId: "node-c", h3Index, isOnAir: true, ...overrides });

const call = (state: WorldState): ReturnType<typeof runBatch> => runBatch(state, "own", 1_001_000, [{ tool: "transmit", message: "copper to spare", scope: "regional" }]);
const heard = (state: WorldState): WorldState["agents"][string]["rfInboxBuffer"] => call(state).state.agents.far!.rfInboxBuffer;

test("relays pass a stranger's call from one to the next, and both ends learn by which", () => {
  const state = world();
  relay(state, "r1", H3_WEST);
  expect(heard(state)).toHaveLength(0);
  relay(state, "r2", H3_NORTH);
  const [packet] = heard(state);
  expect(packet).toMatchObject({ fromCallsign: "OWN-1", viaRelay: "r2", bearingDeg: 180 });
  expect(call(state).commandResults[0]?.summary).toContain("(6.0 km over flat ground, sent on by radio_relay r1 over 35.0 km and radio_relay r2 over 35.0 km): received by 0 of your own chassis and 1 of other nodes");
});

test("a relay is silent without power and for those it is locked against, and never carries local talk", () => {
  const reaches = (overrides: Partial<StructureInstance>): boolean => {
    const state = world();
    relay(state, "r1", H3_WEST, overrides);
    relay(state, "r2", H3_NORTH);
    return heard(state).length > 0;
  };
  expect(reaches({ isOnAir: false })).toBe(false);
  expect(reaches({ locked: true })).toBe(false);
  expect(reaches({ locked: true, allowedNodes: ["node-a"] })).toBe(true);
  const state = world();
  relay(state, "r1", H3_WEST);
  relay(state, "r2", H3_NORTH);
  expect(runBatch(state, "own", 1_001_000, [{ tool: "transmit", message: "psst", scope: "local" }]).state.agents.far!.rfInboxBuffer).toHaveLength(0);
});

test("a relay goes on the air with power on its cell, and a flat chassis is heard over it", () => {
  const state = world();
  state.nextFogAtByRegion = { [state.cells[H3_CENTER]!.regionH3]: 999_999 };
  relay(state, "r1", H3_WEST, { isOnAir: false });
  relay(state, "r2", H3_NORTH, { isOnAir: false });
  expect(advanceSubticks(state, 2).state.structures.r1!.isOnAir).toBe(false);
  for (const [i, h3Index] of [H3_WEST, H3_NORTH].entries()) makeOperationalStructure(state, { structureId: `b${String(i)}`, template: "battery_bank", ownerAgentId: "x", ownerNodeId: "node-c", h3Index, storedKwh: 20 });
  const lit = advanceSubticks(state, 2).state;
  expect(lit.structures.r1!.isOnAir).toBe(true);
  lit.agents.own!.chassis.batteryKwh = 0.005;
  expect(advanceSubticks(lit, 2).state.agents.far!.rfInboxBuffer.map((p) => p.message).join()).toContain("shut down");
});

/** Two chassis `km` apart, standing so high over the land around. */
function apart(km: number, fromM: number, toM: number): WorldState {
  const state = world();
  const south = state.cells[H3_CENTER]!;
  Object.assign(state.cells[H3_CENTER]!, { reliefM: fromM });
  Object.assign(state.cells[H3_EAST]!, { lat: south.lat + km / KM_PER_DEG_LAT, reliefM: toM });
  return state;
}

test.each([[5.9, 6.1, 0, 0], [14.5, 14.9, 10, 0], [14.5, 14.9, 0, 10], [25.6, 26, 40, 0], [45.3, 45.8, 40, 40], [5.9, 6.1, -30, 0]])(
  "a call is heard at %f km and not at %f km between %i m and %i m over the land", (near, far, fromM, toM) => {
    expect(heard(apart(near, fromM, toM))).toHaveLength(1);
    expect(heard(apart(far, fromM, toM))).toHaveLength(0);
  });

test("a stronger aerial and a storm count on a hill as they do on the plain", () => {
  const state = apart(31, 40, 0);
  expect(heard(state)).toHaveLength(0);
  state.agents.own!.auxRetrofits = ["high_gain_rf", null];
  expect(heard(state)).toHaveLength(1);
  state.activeEvents.push({ eventId: "wx", kind: "acid_dust_front", precursorAtEpochMin: 0, startedAtEpochMin: 0, endsAtEpochMin: 99_999, precursorEmitted: true, activeEmitted: true, endedEmitted: false, warnedUnitIds: [], area: OVERHEAD });
  expect(heard(state)).toHaveLength(0);
});

test("a call that reached no other node says so, and where the one channel that would stands", () => {
  const state = apart(20, 0, 0);
  const said = call(state);
  expect(said.commandResults[0]?.summary).toContain("No other node has a receiver in reach; CH-00 orbital_beacon reaches every receiver on Earth for 0.15 kWh, free now");
  const spent = runBatch(said.state, "own", 1_002_000, [{ tool: "transmit", message: "anybody", scope: "orbital_beacon" }]).state;
  expect(call(spent).commandResults[0]?.summary).toContain("free again for this node in 120 min");
  expect(call(apart(3, 0, 0)).commandResults[0]?.summary).not.toContain("CH-00");
});

test("who comes within reach of a relay later still gets the calls of the last day, once each, unless it is locked against them", () => {
  const start = (overrides: Partial<StructureInstance> = {}): WorldState => {
    const state = world();
    state.nextFogAtByRegion = { [state.cells[H3_CENTER]!.regionH3]: 999_999 };
    relay(state, "r1", H3_WEST, overrides);
    makeOperationalStructure(state, { structureId: "bank", template: "battery_bank", ownerAgentId: "x", ownerNodeId: "node-c", h3Index: H3_WEST, storedKwh: 80 });
    return call(state).state;
  };
  const arrives = (state: WorldState): readonly { message: string; viaRelay?: string }[] => {
    state.agents.far!.h3Index = H3_NORTH;
    return advanceSubticks(state, 3).state.agents.far!.rfInboxBuffer;
  };
  const kept = start({ allowedNodes: ["node-a"] });
  expect(kept.agents.far!.rfInboxBuffer).toHaveLength(0);
  expect(arrives(kept)).toMatchObject([{ message: "copper to spare", viaRelay: "r1" }]);
  expect(arrives(start({ allowedNodes: ["node-a"], locked: true }))).toHaveLength(0);
  const old = start();
  old.clock.epochMin += 25 * 60;
  expect(arrives(old)).toHaveLength(0);
});
