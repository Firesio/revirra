import { expect, test } from "vitest";
import {
  ballisticFlightMin,
  localSolarMinute,
  solarElevationDeg,
  windAt,
  type HexCell,
  type WorldState,
} from "../src/index";
import { CATALOGUE, H3_CENTER, H3_EAST, OVERHEAD, advanceSubticks, createFixtureWorld, makeCell, makeOperationalStructure, makeUnit, runBatch } from "./fixtures";

const FAR = "87658c4a9ffffff";
const FAR_NEXT = "87658c4acffffff";
/** Minutes after 08:00 UTC at which it is `hour` UTC on the first day. */
const atUtc = (hour: number): number => (hour - 8) * 60;

function farGround(overrides: Partial<HexCell> = {}): HexCell[] {
  const place = { lat: 16.05, lon: 108.13, regionH3: "83658cfffffffff", ...overrides };
  return [makeCell(FAR, { ...place, neighbors: [FAR_NEXT] }), makeCell(FAR_NEXT, { ...place, lon: 108.16, neighbors: [FAR] })];
}

function worldWithFarGround(overrides: Partial<HexCell> = {}): WorldState {
  const world = createFixtureWorld([makeUnit("u1", "LARK-1", H3_CENTER, "SURVEYOR", "node-a")]);
  for (const cell of farGround(overrides)) world.cells[cell.h3Index] = cell;
  return world;
}

test("the sun stands highest at local noon, wherever that is", () => {
  const places = [
    { name: "San Francisco", lat: 37.77, lon: -122.42, noonUtc: 20.16 },
    { name: "Da Nang", lat: 16.05, lon: 108.2, noonUtc: 4.79 + 24 },
    { name: "London", lat: 51.5, lon: 0, noonUtc: 12 },
  ];
  for (const at of places) {
    const noon = atUtc(at.noonUtc);
    expect(Math.abs(localSolarMinute(noon, at.lon) - 720), at.name).toBeLessThan(2);
    // 12 April: the sun is close to 8.6 degrees north of the equator.
    expect(Math.abs(solarElevationDeg(noon, at) - (90 - Math.abs(at.lat - 8.6))), at.name).toBeLessThan(1);
    expect(solarElevationDeg(noon + 720, at), at.name).toBeLessThan(0);
  }
});

test("polar ground has a midnight sun in June and no day in December", () => {
  const north = { lat: 80, lon: 20 };
  const minutes = (dayOfYear: number) => Array.from({ length: 24 }, (_, h) => (dayOfYear - 102) * 1440 + h * 60);
  expect(Math.min(...minutes(172).map((m) => solarElevationDeg(m, north)))).toBeGreaterThan(0);
  expect(Math.max(...minutes(355).map((m) => solarElevationDeg(m, north)))).toBeLessThan(0);
});

test("trade winds blow west and temperate winds blow east on average", () => {
  const state = createFixtureWorld([]);
  const eastward = (lat: number): number => {
    let sum = 0;
    for (let h = 0; h < 2000; h += 1) {
      state.clock.epochMin = h * 60;
      const wind = windAt(state, { lat, lon: 30 });
      expect(wind.speedMs).toBeLessThanOrEqual(24);
      sum += Math.sin((wind.towardDeg * Math.PI) / 180) * wind.speedMs;
    }
    return sum / 2000;
  };
  expect(eastward(8)).toBeLessThan(-2);
  expect(eastward(50)).toBeGreaterThan(2);
});

test("flight time follows the least-energy arc", () => {
  const minutes = [100, 500, 1500, 5000, 10_000, 20_000].map((km) => Math.round(ballisticFlightMin(km)));
  expect(minutes).toEqual([2, 5, 10, 21, 32, 42]);
});

test("a lift carries the chassis across the globe, lands beside the target and sends the pod to servicing", () => {
  const world = worldWithFarGround();
  world.agents.u1!.inventory = { copper: 10 };
  const called = runBatch(world, "u1", 1_001_000, [{ tool: "lift", targetH3: FAR }]);
  expect(called.commandResults[0]).toMatchObject({ ok: true });
  const flying = advanceSubticks(called.state, 11).state;
  expect(flying.agents.u1).toMatchObject({ lifecycleState: "IN_TRANSIT", h3Index: H3_CENTER, transit: { toH3: FAR } });
  expect(runBatch(flying, "u1", 1, [{ tool: "survey" }]).commandResults[0]?.fault?.code).toBe("LIFECYCLE_BLOCKED");
  const landed = advanceSubticks(flying, 14).state;
  expect([FAR, FAR_NEXT]).toContain(landed.agents.u1!.h3Index);
  expect(landed.agents.u1).toMatchObject({ lifecycleState: "ACTIVE", inventory: { copper: 10 } });
  expect(landed.agents.u1!.transit).toBeUndefined();
  expect(landed.podsReturningByNode["node-a"]).toHaveLength(1);
});

test("a landing pad brings the pod down exactly on it", () => {
  for (let seed = 1; seed <= 8; seed += 1) {
    const world = worldWithFarGround();
    world.rngState = seed * 7919;
    makeOperationalStructure(world, { structureId: "pad", template: "landing_pad", ownerAgentId: "x", ownerNodeId: "node-z", h3Index: FAR });
    const flown = advanceSubticks(runBatch(world, "u1", 1_001_000, [{ tool: "lift", targetH3: FAR }]).state, 25).state;
    expect(flown.agents.u1!.h3Index).toBe(FAR);
  }
});

test("lifts are refused for short hops, heavy cargo, storms, open water, unknown ground and empty hangars", () => {
  const refusal = (world: WorldState, targetH3 = FAR): string =>
    runBatch(world, "u1", 1, [{ tool: "lift", targetH3 }]).commandResults[0]?.fault?.message ?? "accepted";
  expect(refusal(worldWithFarGround())).toBe("accepted");
  expect(refusal(worldWithFarGround(), H3_EAST)).toContain("drive there instead");
  expect(refusal(worldWithFarGround({ isWater: true }))).toContain("open water");
  expect(refusal(worldWithFarGround(), "87ffffff")).toContain("no orbital chart");
  const heavy = worldWithFarGround();
  heavy.agents.u1!.inventory = { scrap_steel: 100 };
  expect(refusal(heavy)).toContain("pod limit");
  const stormy = worldWithFarGround();
  stormy.activeEvents = [{ eventId: "wx", kind: "acid_dust_front", precursorAtEpochMin: 0, startedAtEpochMin: 0, endsAtEpochMin: 9999, precursorEmitted: true, activeEmitted: true, endedEmitted: false, warnedUnitIds: [], area: OVERHEAD }];
  expect(refusal(stormy)).toContain("storm overhead");
  const spent = worldWithFarGround();
  spent.podsReturningByNode["node-a"] = [spent.clock.epochMin + 60, spent.clock.epochMin + 600];
  expect(refusal(spent)).toContain("next one ready in 1 h");
});

test("a storm is felt only under it", () => {
  const world = worldWithFarGround();
  world.agents.u2 = makeUnit("u2", "FAR-1", FAR);
  world.activeEvents = [{ eventId: "wx", kind: "acid_dust_front", precursorAtEpochMin: 0, startedAtEpochMin: 0, endsAtEpochMin: 9999, precursorEmitted: true, activeEmitted: true, endedEmitted: false, warnedUnitIds: [], area: OVERHEAD }];
  const after = advanceSubticks(world, 20).state;
  const wearOnly = 100 - CATALOGUE.wear.hullPctPerHour;
  expect(after.agents.u1!.chassis.hullPct).toBeLessThan(wearOnly);
  expect(after.agents.u2!.chassis.hullPct).toBeCloseTo(wearOnly, 6);
});
