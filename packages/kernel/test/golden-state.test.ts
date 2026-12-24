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
  "power_line", "auto_digger", "parts_workshop", "filter_tower",
];
const SITES = DESIGNS.map((_, i) => `88283082${String(i).padStart(2, "0")}fffff`);
const STOCK = {
  scrap_steel: 4000, copper: 900, silicon_waste: 500, aggregate: 4000, carbon_slag: 800,
  precision_parts: 40, neutralizer_chem: 600, fresh_water: 600, seed_moss: 20,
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
      if (unit.taskQueue.length > 0 || i % 5 !== 0) continue;
      if (unit.agentId === "u1") feed({ type: "CLIENT_HEARTBEAT", nodeId: unit.nodeId, nowMs });
      feed(orders(state, driver, unit.agentId, nowMs));
    }
    feed({ type: "SUBTICK", nowMs });
    if (i % 40 === 0) hash.update(portable(state));
  }
  hash.update(portable(state));
  const templates = new Set(Object.values(state.structures).filter((s) => s.status !== "IN_PROGRESS").map((s) => s.template));
  return { hash: hash.digest("hex"), templates: templates.size, history: [...seen].sort().join(" ") };
}

/** Last moved by D-90 to D-92: spare current that fills electrolyte, which leaks and is drawn on by a recharge, wind that is strong only on crests, and a locker in every depot that calls its offers out. Before that by D-86 to D-88: calls that carry by the height of both antennas and relays that keep them, a cheaper relay, filter towers that thin fog and dust and catch residue, ground held by their fields and no longer by current, notices to guests and rivals; the scripted builder now also raises a filter_tower, and its node links up before it orders, as the server does. Before that by D-83 and D-84: masts that feed the cells around them and span 8 km, one charge for a whole grid, tools that run on the wire, ground held by current, and fog with a depth that thins out with height. Before that by D-73 to D-82: harder deposits, crowded collectors, four kinds of seed, cover that filters fog, banks that wait for each other, stronger pads, parked chassis that charge themselves, receipts on the radio, calls of flat chassis, the hood of a seed_bed, refusals that name the real reason, gifts of charge without a floor, and relays that need power and send on what they hear. */
const PINNED = [
  [7, "42d67522e18b76f1baa2bc790d3ed26e3f18cf189feb4da4a9faea81f65c1622"],
  [42, "e56bff2c4e535ae51446c914f24516e53756e8580001bfbd36e2b25e00db65af"],
  [2427, "5d94f9c41591d1d604ccd944b8917edb4d61d6ae767f96a9e50f354362743045"],
] as const;

/** One run takes some 3 s, and longer beside other work: the usual 5 s cut it short now and then. */
test.each(PINNED)("seed %i replays to the pinned world history", (seed, pinned) => {
  const result = run(seed);
  expect(result.templates).toBe(DESIGNS.length);
  expect(result.history).toContain("WEATHER_STARTED");
  expect(result.history).toContain("STRIP_MINED");
  expect(result.history).toContain("UNIT_SERVICED");
  expect(result.hash).toBe(pinned);
}, 20_000);
