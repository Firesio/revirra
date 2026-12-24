/** Filter towers (D-88): what a field covers and takes out, what it lives on, where the acid goes, and whose ground it makes. */

import { expect, test } from "vitest";
import { computeOperationalTerritory, describeAir, fieldLinks, filteredCells, fogAcidAt, type HexCell, type StructureInstance, type WorldState } from "../src/index";
import { dustLeftAt } from "../src/helpers/air-filter";
import { soilPhOf } from "../src/helpers/structure-report";
import { CATALOGUE, OVERHEAD, advanceSubticks, createFixtureWorld, makeCell, makeOperationalStructure, makeUnit, runBatch } from "./fixtures";

const HOUR = 20;
const STEP_KM = 2.4;
const KM_LON = 111.2 * Math.cos((37.8 * Math.PI) / 180);
const SIDE = 13;
const id = (q: number, r: number): string => `hex_${String(q)}_${String(r)}`;
const BESIDE = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, -1], [-1, 1]] as const;
const strangers = { ownerAgentId: "str", ownerNodeId: "node-b" };

/** A comb of cells as far apart as real ones; q runs east, r north-east. */
function world(): WorldState {
  const state = createFixtureWorld([makeUnit("own", "OWN-1", id(0, 0), "EXTRACTOR", "node-a"), makeUnit("str", "STR-1", id(3, 0), "HAULER", "node-b")]);
  const cells: HexCell[] = [];
  for (let q = -SIDE; q <= SIDE; q += 1) {
    for (let r = -SIDE; r <= SIDE; r += 1) {
      cells.push(makeCell(id(q, r), { lon: -0.4 + ((q + r / 2) * STEP_KM) / KM_LON, lat: 37.8 + (r * STEP_KM * Math.sqrt(3)) / 2 / 111.2, neighbors: BESIDE.map(([dq, dr]) => id(q + dq, r + dr)) }));
    }
  }
  state.cells = Object.fromEntries(cells.map((c) => [c.h3Index, c]));
  state.nextFogAtByRegion = { [cells[0]!.regionH3]: 999_999 };
  state.nextFrontAtByRegion = { [cells[0]!.regionH3]: 999_999 };
  for (const unit of Object.values(state.agents)) delete unit.spawnShieldUntilEpochMin;
  return state;
}

const tower = (state: WorldState, name: string, q: number, r: number, more: Partial<StructureInstance> = {}): StructureInstance =>
  makeOperationalStructure(state, { structureId: name, template: "filter_tower", ownerAgentId: "own", ownerNodeId: "node-a", h3Index: id(q, r), fieldStrength: 1, reserveKwh: 8, ...more });
const bank = (state: WorldState, q: number, r: number): StructureInstance =>
  makeOperationalStructure(state, { structureId: `bank_${String(q)}_${String(r)}`, template: "battery_bank", ownerAgentId: "own", ownerNodeId: "node-a", h3Index: id(q, r), storedKwh: 80 });
/** A bank of fog that stays over everything, its vapour drifting east. */
const fogBound = (state: WorldState): void => { state.acidFogs.push({ fogId: "fog_1", lat: 37.8, lon: -0.4, radiusKm: 40, depthM: 1000, towardDeg: 90, kmPerHour: 0, endsAtEpochMin: 999_999, warnedUnitIds: [] }); };
const lay = (state: WorldState): void => { for (const [h3, field] of filteredCells(state, CATALOGUE)) state.cells[h3]!.filter = field; };
const covered = (state: WorldState): number => filteredCells(state, CATALOGUE).size;
const acidAt = (state: WorldState, q: number, r: number): number => fogAcidAt(state, state.cells[id(q, r)], CATALOGUE);

test("one tower filters its cell and the six beside it, two within 10 km the ground between, three all they stand around", () => {
  const state = world();
  tower(state, "a", 0, 0);
  expect(covered(state)).toBe(7);
  tower(state, "b", 4, 0);
  expect(covered(state)).toBeGreaterThan(14);
  expect(filteredCells(state, CATALOGUE).has(id(2, 0))).toBe(true);
  const two = covered(state);
  tower(state, "c", 0, 4);
  expect(covered(state)).toBeGreaterThan(two + 7);
  expect(filteredCells(state, CATALOGUE).has(id(1, 2))).toBe(true);
  expect(fieldLinks(state, CATALOGUE)).toHaveLength(3);
  state.structures.c!.fieldStrength = 0;
  expect(covered(state)).toBe(two);
  tower(state, "far", -5, 0);
  expect(covered(state)).toBe(two + 7);
});

test("fields of two owners join unless one is locked to the other, and the ground falls to the nearer and stronger", () => {
  const state = world();
  tower(state, "a", 0, 0);
  const theirs = tower(state, "b", 3, 0, strangers);
  expect(fieldLinks(state, CATALOGUE)).toHaveLength(1);
  const mine = (): number => Object.values(computeOperationalTerritory(state, CATALOGUE)).filter((t) => t.ownerNodeId === "node-a").length;
  expect(mine()).toBeGreaterThanOrEqual(7);
  theirs.locked = true;
  expect(fieldLinks(state, CATALOGUE)).toHaveLength(0);
  const rival = tower(state, "c", 1, 0, strangers);
  const contested = mine();
  expect(contested).toBeLessThan(7);
  rival.fieldStrength = 0.2;
  expect(mine()).toBeGreaterThan(contested);
});

test("a field thins the vapour on its way: most in the middle, twice where two overlap, and less and less behind it", () => {
  const state = world();
  fogBound(state);
  expect(acidAt(state, 0, 0)).toBeGreaterThan(0.95);
  tower(state, "a", 0, 0);
  lay(state);
  const [rim, middle, behind, far] = [acidAt(state, -1, 0), acidAt(state, 0, 0), acidAt(state, 2, 0), acidAt(state, 7, 0)];
  expect(rim).toBeLessThan(0.4);
  expect(middle).toBeLessThan(rim);
  expect(behind).toBeLessThan(0.3);
  expect(far).toBeGreaterThan(behind);
  const one = dustLeftAt(state.cells[id(0, 0)]);
  tower(state, "b", 1, 0);
  lay(state);
  expect(dustLeftAt(state.cells[id(0, 0)])).toBeCloseTo(one ** 2, 6);
  state.structures.a!.fieldStrength = 0.3;
  delete state.structures.b;
  lay(state);
  expect(dustLeftAt(state.cells[id(0, 0)])).toBeCloseTo(one ** 0.3, 6);
});

test("a field takes little current in clear air and eight times that in fog, runs on its capacitors a while, and opens the ground when they are empty", () => {
  const hoursUp = (isFoggy: boolean): number => {
    let state = world();
    if (isFoggy) fogBound(state);
    tower(state, "a", 0, 0);
    let hours = 0;
    while ((state.structures.a?.fieldStrength ?? 0) > 0.5 && hours < 90) { state = advanceSubticks(state, HOUR).state; hours += 1; }
    expect(computeOperationalTerritory(state, CATALOGUE)).toEqual(hours < 90 ? {} : expect.anything());
    return hours;
  };
  expect(hoursUp(false)).toBeGreaterThan(48);
  const inFog = hoursUp(true);
  expect(inFog).toBeGreaterThanOrEqual(6);
  expect(inFog).toBeLessThan(10);
});

test("its node hears when a field goes down and why, and weak current makes a weak field", () => {
  const state = world();
  tower(state, "a", 0, 0, { reserveKwh: 0.01 });
  const after = advanceSubticks(state, HOUR).state;
  expect(after.agents.own!.pendingEvents.map((e) => e.summary).join()).toContain("is down: no current and nothing left in its capacitors");
  const fed = world();
  tower(fed, "a", 0, 0);
  bank(fed, 0, 0);
  fed.structures.a!.throttlePct = 40;
  expect(advanceSubticks(fed, 2).state.structures.a!.fieldStrength).toBeCloseTo(0.4, 2);
});

test("what it takes out of the air lies in its hopper: full, the field goes down; with lime it turns to aggregate and nothing is lost", () => {
  const run = (chem: number): WorldState => {
    const state = world();
    fogBound(state);
    tower(state, "a", 0, 0, { storageInventory: { acid_residue: 120, ...(chem ? { neutralizer_chem: chem } : {}) } });
    bank(state, 0, 0);
    return advanceSubticks(state, 8 * HOUR).state;
  };
  const full = run(0);
  expect(full.structures.a!.storageInventory.acid_residue).toBeCloseTo(150, 1);
  expect(full.structures.a!.fieldStrength).toBe(0);
  expect(full.agents.own!.pendingEvents.map((e) => e.summary).join()).toContain("hopper is full of acid_residue");
  const limed = run(60);
  expect(limed.structures.a!.fieldStrength).toBeGreaterThan(0.9);
  const held = limed.structures.a!.storageInventory;
  const made = limed.cells[id(0, 0)]!.groundItems.aggregate ?? 0;
  const bound = made * 0.8;
  expect(60 - (held.neutralizer_chem ?? 0)).toBeCloseTo(made * 0.2, 1);
  expect((held.acid_residue ?? 0) + bound).toBeGreaterThan(120);
});

test("residue dropped on somebody's ground sours it, names who dropped it, and lime beside it stops that", () => {
  const dump = (chem: number): WorldState => {
    const state = world();
    tower(state, "b", 1, 0, strangers);
    lay(state);
    state.agents.own!.inventory = { acid_residue: 100 };
    state.cells[id(0, 0)]!.groundItems = chem ? { neutralizer_chem: chem } : {};
    state.cells[id(0, 0)]!.revivalMetrics.soilHealth = 0.8;
    const dropped = runBatch(state, "own", 1_001_000, [{ tool: "cargo", op: "drop", item: "acid_residue" }]).state;
    return advanceSubticks(dropped, 40 * HOUR).state;
  };
  const sour = dump(0);
  const cell = sour.cells[id(0, 0)]!;
  expect(soilPhOf(0.8) - soilPhOf(cell.revivalMetrics.soilHealth)).toBeGreaterThan(0.9);
  expect(cell.tailingsLoad).toBeGreaterThan(0.05);
  expect(cell.traces?.some((t) => t.byNodeId === "node-a" && t.act.includes("set down acid_residue"))).toBe(true);
  expect(sour.agents.str!.pendingEvents.some((e) => e.type === "SOIL_SOURED")).toBe(true);
  expect(dump(30).cells[id(0, 0)]!.revivalMetrics.soilHealth).toBeCloseTo(0.8, 6);
});

test("filtered ground fares better by itself: cleaner air, slower wear, light through a dust front", () => {
  const after = (hasTower: boolean): WorldState => {
    const state = world();
    state.activeEvents.push({ eventId: "wx", kind: "acid_dust_front", precursorAtEpochMin: 0, startedAtEpochMin: 0, endsAtEpochMin: 999_999, precursorEmitted: true, activeEmitted: true, endedEmitted: false, warnedUnitIds: [], area: OVERHEAD });
    if (hasTower) { tower(state, "a", 1, 0); bank(state, 1, 0); }
    makeOperationalStructure(state, { structureId: "pad", template: "solar_pad", ownerAgentId: "own", ownerNodeId: "node-a", h3Index: id(0, 0) });
    return advanceSubticks(state, 2 * HOUR).state;
  };
  const [bare, kept] = [after(false), after(true)];
  expect(kept.structures.pad!.integrityPct).toBeGreaterThan(bare.structures.pad!.integrityPct);
  expect(kept.structures.pad!.outputKw).toBeGreaterThan((bare.structures.pad!.outputKw ?? 0) * 3);
  expect(kept.agents.own!.chassis.hullPct).toBeGreaterThan(bare.agents.own!.chassis.hullPct);
  expect(kept.cells[id(0, 0)]!.revivalMetrics.airPurity).toBeGreaterThan(bare.cells[id(0, 0)]!.revivalMetrics.airPurity);
});

test("the gauges say who filters what, in figures and without advice", () => {
  const state = world();
  expect(describeAir(state, state.agents.own!, CATALOGUE).text).toBe("nothing filters the air here");
  tower(state, "a", 2, 0, strangers);
  expect(describeAir(state, state.agents.own!, CATALOGUE).text).toContain("a field glows 2.4 km E");
  tower(state, "b", 0, 0);
  lay(state);
  const { text } = describeAir(state, state.agents.own!, CATALOGUE);
  expect(text).toContain("filtered by filter_tower b of NODE:node-a (on this cell), field at 100%");
  expect(text).toContain("joined with the field of a of NODE:node-b");
  const plate = runBatch(state, "own", 1_001_000, [{ tool: "inspect", targetId: "b" }]).commandResults[0]?.summary ?? "";
  expect(plate).toContain("draws 0.15 kW in clear air and up to 1.2 under fog or dust, 8.0 of 8 kWh in its capacitors");
  expect(`${text}${plate}`).not.toMatch(/should|better|consider|recommend/);
});

test("a node hears once when the field of another becomes the stronger one beside its tower", () => {
  const state = world();
  tower(state, "a", 0, 0, { fieldStrength: 0.3 });
  tower(state, "b", 1, 0, strangers);
  bank(state, 0, 0);
  bank(state, 1, 0);
  state.structures.a!.throttlePct = 30;
  const heard = advanceSubticks(state, 4 * HOUR).state.agents.own!.pendingEvents.filter((e) => e.type === "FIELD_OUTWEIGHED");
  expect(heard).toHaveLength(1);
  expect(heard[0]?.summary).toContain("the field of NODE:node-b is now the stronger one over");
  expect(heard[0]?.summary).toContain(`h3:${id(1, 0)}`);
});

test("a tower is built from steel and copper alone and holds its field as soon as current reaches it", () => {
  const state = world();
  state.agents.own!.inventory = { scrap_steel: 70, copper: 18 };
  bank(state, 0, 0);
  const ordered = runBatch(state, "own", 1_001_000, [{ tool: "build", template: "filter_tower" }]);
  expect(ordered.commandResults[0]?.fault).toBeUndefined();
  const built = advanceSubticks(ordered.state, HOUR).state;
  const raised = Object.values(built.structures).find((s) => s.template === "filter_tower");
  expect(raised).toMatchObject({ status: "OPERATIONAL", ownerNodeId: "node-a" });
  expect(raised?.fieldStrength).toBeGreaterThan(0.95);
  expect(Object.keys(computeOperationalTerritory(built, CATALOGUE))).toHaveLength(7);
});
