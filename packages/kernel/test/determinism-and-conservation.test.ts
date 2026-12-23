import { CATALOGUE } from "@revirra/catalogue";
import { expect, test } from "vitest";
import { RETROFIT_IDS, stepKernel, type KernelEnvelope, type MaterialRecord, type RetrofitId } from "../src/index";
import { computeChassisStats } from "../src/helpers/chassis-math";
import {
  H3_CENTER,
  H3_EAST,
  H3_SOUTH_FORD,
  H3_SOUTH_WATER,
  advanceSubticks,
  createFixtureWorld,
  makeUnit,
  runBatch,
} from "./fixtures";

function runDeterministicTrace(seed: number) {
  const envelopes: KernelEnvelope[] = [
    {
      type: "COMMAND_BATCH",
      agentId: "u1",
      nowMs: 1_005_000,
      toolCalls: [
        { tool: "survey", radius: 1 },
        { tool: "extract", material: "copper", targetKg: 12, mode: "selective" },
      ],
    },
    { type: "SUBTICK", nowMs: 1_015_000 },
    { type: "SUBTICK", nowMs: 1_030_000 },
    { type: "SUBTICK", nowMs: 1_045_000 },
  ];
  let s = createFixtureWorld([makeUnit("u1", "AURELIA-01", H3_CENTER, "EXTRACTOR")], [], seed);
  for (const env of envelopes) {
    s = stepKernel(s, env, CATALOGUE).state;
  }
  return s;
}

test("determinism: bit-identical states for identical seeds and envelopes", () => {
  expect(runDeterministicTrace(1337)).toEqual(runDeterministicTrace(1337));
});

test("conservation: extracted copper and peer transfers conserve exact mass", () => {
  const u1 = makeUnit("u1", "AURELIA-01", H3_CENTER, "EXTRACTOR");
  const u2 = makeUnit("u2", "BOREAL-02", H3_CENTER, "HAULER");
  let state = createFixtureWorld([u1, u2]);
  const initialCu = state.cells[H3_CENTER]?.resources.copper ?? 0;

  state = runBatch(state, "u1", 1_001_000, [
    { tool: "extract", material: "copper", targetKg: 15, mode: "selective" },
  ]).state;
  const afterExtract = advanceSubticks(state, 10);
  state = afterExtract.state;

  expect(state.agents.u1?.inventory.copper ?? 0).toBe(15);
  expect((state.agents.u1?.inventory.copper ?? 0) + (state.cells[H3_CENTER]?.resources.copper ?? 0)).toBe(initialCu);

  state = runBatch(state, "u1", afterExtract.nowMs + 1000, [
    { tool: "give", targetAgentId: "u2", item: "copper", qty: 7 },
  ]).state;
  state = advanceSubticks(state, 4, afterExtract.nowMs + 1000).state;
  expect(state.agents.u1?.inventory.copper ?? 0).toBe(8);
  expect(state.agents.u2?.inventory.copper ?? 0).toBe(7);
});

function besideRepairBay() {
  const u1 = makeUnit("u1", "RIG-01", H3_CENTER, "BUILDER");
  u1.inventory = { scrap_steel: 200, copper: 60, aggregate: 160 };
  const staged = runBatch(createFixtureWorld([u1]), "u1", 1_001_000, [{ tool: "build", template: "shelter_repair_bay" }]).state;
  return advanceSubticks(staged, 15, 1_001_000);
}

/** Takes `module` out of a chassis that already carries `cargo`. */
function takeOut(module: RetrofitId, cargo: MaterialRecord) {
  const built = besideRepairBay();
  const unit = built.state.agents.u1!;
  unit.auxRetrofits = [module, null];
  unit.inventory = { ...cargo };
  built.state.cells[H3_CENTER]!.groundItems = {};
  const order = runBatch(built.state, "u1", built.nowMs + 1000, [{ tool: "service", targetId: "self", action: "retrofit", module, removeModule: true }]);
  const { agents, cells } = advanceSubticks(order.state, 10, built.nowMs + 1000).state;
  return { unit: agents.u1!, ground: cells[H3_CENTER]!.groundItems };
}

test.each(RETROFIT_IDS)("conservation: taking %s out gives back all of its materials", (module) => {
  const { unit, ground } = takeOut(module, {});
  expect(unit.auxRetrofits).toEqual([null, null]);
  expect(unit.inventory).toEqual(CATALOGUE.retrofits[module].bom);
  expect(ground).toEqual({});
});

test("conservation: a full rack keeps its load, and the module's materials go to the ground", () => {
  const { unit, ground } = takeOut("aux_battery", { aggregate: 145 });
  expect(unit.inventory).toEqual({ aggregate: 145, copper: 5 });
  expect(ground).toEqual({ copper: 10, precision_parts: 1 });
});

test.each(RETROFIT_IDS)("conservation: fitting %s moves its materials from the rack to the frame", (module) => {
  const built = besideRepairBay();
  built.state.agents.u1!.inventory = { ...CATALOGUE.retrofits[module].bom };
  const before = computeChassisStats(built.state.agents.u1!, CATALOGUE);

  const order = runBatch(built.state, "u1", built.nowMs + 1000, [{ tool: "service", targetId: "self", action: "retrofit", module }]);
  const fitted = advanceSubticks(order.state, 10, built.nowMs + 1000).state.agents.u1!;
  const after = computeChassisStats(fitted, CATALOGUE);
  expect(fitted.auxRetrofits[0]).toBe(module);
  expect(after.cargoMassKg).toBe(0);
  expect(after.dryPlusRetrofitMassKg - before.dryPlusRetrofitMassKg).toBe(before.cargoMassKg);
});

test("guards: enforces precision_parts BOM shortfall and water/ford terrain constraints", () => {
  const u1 = makeUnit("u1", "AURELIA-01", H3_CENTER, "BUILDER");
  u1.inventory = { scrap_steel: 200, copper: 50, aggregate: 150 };
  const state = createFixtureWorld([u1]);

  const res = runBatch(state, "u1", 1_001_000, [
    { tool: "build", template: "wind_turbine" },
    { tool: "navigate", targetH3: H3_SOUTH_WATER },
    { tool: "navigate", targetH3: H3_SOUTH_FORD },
  ]);

  expect(res.commandResults[0]?.fault?.code).toBe("BOM_SHORTFALL");
  expect(res.commandResults[0]?.fault?.message).toContain("precision_parts");
  expect(res.commandResults[1]?.fault?.code).toBe("WATER_IMPENETRABLE");
  expect(res.commandResults[2]?.ok).toBe(true);
});

test("a hand-over needs both on one cell; digging can be ordered while driving there", () => {
  const u1 = makeUnit("u1", "AURELIA-01", H3_CENTER, "HAULER");
  const u2 = makeUnit("u2", "BOREAL-02", H3_EAST, "HAULER");
  u1.inventory = { copper: 10 };
  const initial = createFixtureWorld([u1, u2]);

  const farGive = runBatch(initial, "u1", 1_001_000, [
    { tool: "give", targetAgentId: "u2", item: "copper", qty: 5 },
    { tool: "navigate", targetH3: H3_EAST },
  ]);
  expect(farGive.commandResults[0]?.fault?.code).toBe("COLOCATION_REQUIRED");
  expect(farGive.commandResults[1]?.ok).toBe(true);

  const moving = stepKernel(farGive.state, { type: "SUBTICK", nowMs: 1_015_000 }, CATALOGUE).state;
  const conflict = runBatch(moving, "u1", 1_016_000, [
    { tool: "extract", material: "copper", targetKg: 5 },
  ]);
  expect(conflict.commandResults[0]?.ok).toBe(true);
  expect(conflict.state.agents.u1!.taskQueue.map((t) => t.input.tool)).toEqual(["navigate", "extract"]);
});
