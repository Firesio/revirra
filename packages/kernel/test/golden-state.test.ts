/**
 * Long scripted runs whose full world history is pinned by hash: a change to catalogue numbers,
 * their order or the kernel's rules shows up here. Update the hashes only for an intended change.
 * Numbers are pinned to six decimals: the last bit of `Math.sin` and its kin differs between processors.
 */

import { createHash } from "node:crypto";
import { expect, test } from "vitest";
import { nextInt, stepKernel, type KernelEnvelope, type ToolCallInput, type WorldState } from "../src/index";
import { CATALOGUE, createFixtureWorld, makeCell, makeUnit } from "./fixtures";

const SUBTICKS = 2400;
const DESIGNS = [
  "solar_pad", "slag_burner", "geothermal_tap", "water_condenser", "storage_depot", "landing_pad", "radio_relay",
  "soil_neutralizer", "seed_bed", "shelter_repair_bay", "wind_turbine", "battery_bank", "sensor_mast",
];
const SITES = DESIGNS.map((_, i) => `88283082${String(i).padStart(2, "0")}fffff`);
const STOCK = {
  scrap_steel: 4000, copper: 900, silicon_waste: 500, aggregate: 4000, carbon_slag: 800,
  precision_parts: 40, neutralizer_chem: 600, fresh_water: 600, bio_sample: 20,
};
const RETROFITS = ["aux_battery", "acid_plating", "solar_canopy", "high_gain_rf", "cargo_rack_ext"] as const;

function sites() {
  return SITES.map((h3, i) =>
    makeCell(h3, {
      lon: -0.4 + i * 0.004,
      elevationM: 60 - i * 2,
      geothermalIndex: 0.9,
      neighbors: [SITES[i - 1], SITES[i + 1]].filter((n): n is string => n !== undefined),
      resources: { scrap_steel: 900, copper: 300, silicon_waste: 200, carbon_slag: 300 },
      groundItems: { ...STOCK },
    }),
  );
}

function startWorld(seed: number): WorldState {
  const crew = [
    makeUnit("u1", "ONE-1", SITES[0], "BUILDER", "node-a"),
    makeUnit("u2", "TWO-1", SITES[4], "EXTRACTOR", "node-a"),
    makeUnit("u3", "THREE-1", SITES[8], "HAULER", "node-a"),
    makeUnit("u4", "FOUR-1", SITES[12], "SURVEYOR", "node-b"),
  ];
  return { ...createFixtureWorld(crew, [], seed), cells: Object.fromEntries(sites().map((c) => [c.h3Index, c])) };
}

interface Driver {
  rng: number;
  built: number;
}

function roll(driver: Driver, max: number): number {
  const drawn = nextInt(driver.rng, 0, max);
  driver.rng = drawn.nextState;
  return drawn.value;
}

/** The builder raises every design in turn, each on a cell of its own. */
function buildOrders(driver: Driver): ToolCallInput[] {
  const index = driver.built % DESIGNS.length;
  driver.built += 1;
  return [
    { tool: "navigate", targetH3: SITES[index] ?? "" },
    { tool: "build", template: DESIGNS[index] ?? "" },
    { tool: "service", targetId: "self", action: "recharge" },
  ];
}

function fieldOrders(state: WorldState, driver: Driver, unitId: string): ToolCallInput[] {
  const here = state.cells[state.agents[unitId]?.h3Index ?? ""];
  const local = Object.values(state.structures).find((s) => s.h3Index === here?.h3Index);
  const target = local?.structureId ?? "self";
  const next = here?.neighbors[roll(driver, here.neighbors.length - 1)] ?? "";
  const menu: ToolCallInput[] = [
    { tool: "extract", material: "scrap_steel", targetKg: 40 + roll(driver, 80) },
    { tool: "extract", material: "copper", targetKg: 30, mode: "strip" },
    { tool: "navigate", targetH3: next },
    { tool: "service", targetId: target, action: "repair" },
    { tool: "service", targetId: target, action: "upgrade" },
    { tool: "service", targetId: "self", action: "recharge" },
    { tool: "service", targetId: "self", action: "retrofit", module: RETROFITS[roll(driver, 4)] },
    { tool: "cargo", op: "drop", item: "all" },
    { tool: "cargo", op: "pickup", item: "precision_parts", qty: 3 },
    { tool: "survey", radius: 2 },
    { tool: "inspect", targetId: target },
    { tool: "transmit", message: "status", scope: "regional" },
  ];
  return [menu[roll(driver, menu.length - 1)] ?? { tool: "scavenge" }];
}

function orders(state: WorldState, driver: Driver, unitId: string, nowMs: number): KernelEnvelope {
  const toolCalls = unitId === "u1" ? buildOrders(driver) : fieldOrders(state, driver, unitId);
  return { type: "COMMAND_BATCH", agentId: unitId, nowMs, toolCalls };
}

/** The same text on every processor. */
function portable(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) => (typeof v === "number" ? Math.round(v * 1e6) / 1e6 : v));
}

function run(seed: number): { hash: string; templates: number; history: string } {
  const hash = createHash("sha256");
  const driver: Driver = { rng: seed, built: 0 };
  let state = startWorld(seed);
  const seen = new Set<string>();
  const feed = (envelope: KernelEnvelope): void => {
    const step = stepKernel(state, envelope, CATALOGUE);
    state = step.state;
    hash.update(portable([step.events, step.commandResults]));
    for (const e of step.events) seen.add(e.type);
  };
  for (let i = 1; i <= SUBTICKS; i += 1) {
    const nowMs = 1_000_000 + i * 15_000;
    for (const unit of Object.values(state.agents)) {
      if (unit.taskQueue.length === 0 && i % 5 === 0) feed(orders(state, driver, unit.agentId, nowMs));
    }
    if (i % 100 === 0) feed({ type: "CLIENT_HEARTBEAT", nodeId: "node-a", nowMs });
    feed({ type: "SUBTICK", nowMs });
    if (i % 40 === 0) hash.update(portable(state));
  }
  hash.update(portable(state));
  const templates = new Set(Object.values(state.structures).filter((s) => s.status !== "IN_PROGRESS").map((s) => s.template));
  return { hash: hash.digest("hex"), templates: templates.size, history: [...seen].sort().join(" ") };
}

/** Last moved by D-66: structures and hulls fade, repairs take steel, and work leaves traces on its cell. */
const PINNED = [
  [7, "41ce9eddee538d5ef1985d9e50159e8d36de0a660a695b9797a32af325c88a93"],
  [42, "d188d2e1c7da1838f851997b941329e9749476a1f80cab4ae3e25edfb757aea8"],
  [2427, "6e2b6d3d0f3ce296098abb78d478f6dda8444243c50361f0c0b0ee3f179d81af"],
] as const;

test.each(PINNED)("seed %i replays to the pinned world history", (seed, pinned) => {
  const result = run(seed);
  expect(result.templates).toBe(DESIGNS.length);
  expect(result.history).toContain("WEATHER_STARTED");
  expect(result.history).toContain("STRIP_MINED");
  expect(result.history).toContain("UNIT_SERVICED");
  expect(result.hash).toBe(pinned);
});
