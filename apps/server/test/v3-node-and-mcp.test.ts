import { DEFAULT_CATALOGUE, createInitialWorld, stepKernel, type HexCell } from "@revirra/kernel";
import { expect, test } from "vitest";
import { MCP_INITIALIZE_INSTRUCTIONS, MCP_TOOLS } from "../src/mcp/catalog-tools.ts";
import { MAX_UNITS_PER_NODE } from "../src/sector/chassis.ts";
import { SectorKernel } from "../src/sector/kernel-adapter.ts";
import { translateMcpToolCall } from "../src/sector/mcp-tool-bridge.ts";
import { isRecord } from "../src/util.ts";
import { FORBIDDEN_VOCAB, START_MS, deploy, makeCell } from "./world-fixtures.ts";

function makeCells(): HexCell[] {
  const mk = (id: string, lat: number, lon: number, nb: string[]) => makeCell(id, lat, lon, nb, { scrap_steel: 200, copper: 80, aggregate: 150, silicon_waste: 60 });
  return [
    mk("8828308281fffff", 37.77, -122.42, ["8828308283fffff", "8828308285fffff"]),
    mk("8828308283fffff", 37.78, -122.41, ["8828308281fffff", "8828308287fffff"]),
    mk("8828308285fffff", 37.76, -122.43, ["8828308281fffff"]),
    mk("8828308287fffff", 37.79, -122.40, ["8828308283fffff"]),
  ];
}

/** `unit-01`/`unit-02` belong to trust-alpha, `unit-03` to trust-beta; all at the landing hex. */
function makeAdapter(cells: HexCell[]): SectorKernel {
  const kernel = new SectorKernel({ sectorId: "s01-v3-test", seed: 42, cells, landingCorridorH3: cells[0]!.h3Index });
  deploy(kernel, "trust-alpha", { loadout: "SURVEYOR", callsign: "ALPHA-1" });
  deploy(kernel, "trust-alpha", { loadout: "HAULER", callsign: "ALPHA-2" });
  deploy(kernel, "trust-beta", { loadout: "BUILDER", callsign: "BETA-1" });
  return kernel;
}

function assertZeroForbiddenWords(text: string, label: string): void {
  for (const word of FORBIDDEN_VOCAB) {
    expect(new RegExp(`\\b${word}\\b`, "i").test(text), `forbidden "${word}" in ${label}`).toBe(false);
  }
}

test("a node holds four chassis, and a destroyed one keeps its slot while a rebuild is owed", () => {
  const kernel = makeAdapter(makeCells());
  const add = () => kernel.deploy("trust-alpha", { loadout: "EXTRACTOR" }, START_MS);
  expect(add()).toMatchObject({ ok: true });
  expect(add()).toMatchObject({ ok: true });
  expect(add()).toMatchObject({ ok: false, error: "unit_limit_reached", status: 409 });
  expect(MAX_UNITS_PER_NODE).toBe(4);

  kernel.state.agents["unit-01"]!.lifecycleState = "DESTROYED";
  kernel.state.timers.push({ timerId: "tmr_rebuild", kind: "FOUNDRY_REBUILD", dueRealMs: START_MS + 3_600_000, agentId: "unit-01" });
  expect(add()).toMatchObject({ ok: false, error: "unit_limit_reached" });
});

test("translates v3 transmit, service, and configure params cleanly", () => {
  const cells = makeCells();
  const adapter = makeAdapter(cells);
  const state = adapter.state;
  const hauler = state.agents["unit-02"]!;

  const nodeTx = translateMcpToolCall("transmit", { message: "Check ridge", scope: "node", urgent: true }, state, hauler);
  expect(nodeTx).toEqual({ tool: "transmit", message: "Check ridge", scope: "node", urgent: true });

  const beacon = translateMcpToolCall("transmit", { message: "Compact open", scope: "orbital_beacon" }, state, hauler);
  expect(beacon).toEqual({ tool: "transmit", message: "Compact open", scope: "orbital_beacon" });

  const upgrade = translateMcpToolCall("service", { target: "str_00001", action: "upgrade" }, state, hauler);
  expect(upgrade).toMatchObject({ tool: "service", targetId: "str_00001", action: "upgrade" });

  const tow = translateMcpToolCall("service", { target: "ALPHA-1", action: "tow", target_h3: `h3:${cells[1]!.h3Index}` }, state, hauler);
  expect(tow).toMatchObject({ tool: "service", targetId: "unit-01", action: "tow", targetH3: cells[1]!.h3Index });

  const cfg = translateMcpToolCall("configure", { structure: "str_00001", settings: { allow_nodes: ["trust-beta"], grid_tag: "BAY-EAST" } }, state, hauler);
  expect(cfg).toEqual({ tool: "configure", structureId: "str_00001", settings: { allow_nodes: ["trust-beta"], grid_tag: "BAY-EAST" } });
});

test("shares fog of war within a node and keeps other nodes isolated", () => {
  const cells = makeCells();
  const adapter = makeAdapter(cells);
  const farCell = cells[3]!.h3Index;
  const beforePeer = adapter.readTelemetry("unit-02", false);
  expect(beforePeer.telemetry).not.toContain(farCell);

  adapter.executeTool("unit-01", "survey", { radius: 2 }, undefined, 1000);

  const peerDelta = adapter.readTelemetry("unit-02", false);
  const rivalDelta = adapter.readTelemetry("unit-03", false);
  expect(peerDelta.telemetry).toContain(farCell);
  expect(rivalDelta.telemetry).not.toContain(farCell);
  expect(peerDelta.telemetry).not.toMatch(/belief|shadowMuted|sponsorRewards/i);

  const restored = SectorKernel.fromSnapshot(JSON.parse(JSON.stringify(adapter.snapshotEnvelope())));
  expect(restored.readTelemetry("unit-02", false).telemetry).toContain(farCell);
});

function seedCharterScenario(adapter: SectorKernel, homeH3: string): void {
  const state = adapter.state;
  state.structures["str_00001"] = {
    structureId: "str_00001", template: "radio_relay", params: {}, ownerAgentId: "unit-01", ownerNodeId: "trust-alpha",
    tier: 2, allowedNodes: ["trust-beta"], gridTag: "BAY-EAST", h3Index: homeH3, integrityPct: 100,
    status: "OPERATIONAL", buildStagesTotal: 1, buildStagesDone: 1, buildProgressMin: 30, buildTotalMin: 30,
    materialCostPaid: {}, locked: true, storedKwh: 0, storageInventory: {}, settings: {}, activeBurnFuel: null,
    seedBedSeeded: false, offshootProgressHours: 0,
  };
  state.agents["unit-01"]!.gridTag = "BAY-EAST";
  state.agents["unit-03"]!.gridTag = "BAY-EAST";
  state.cells[homeH3]!.isGreenHex = true;
  state.cells[homeH3]!.revivedByNodeId = "trust-alpha";
  state.awardedMilestones = { "trust-alpha": ["green_1", "relay_online"] };
}

test("projects v3 web snapshot fields, multi-axis standings, and zero forbidden vocab", () => {
  const cells = makeCells();
  const adapter = makeAdapter(cells);
  seedCharterScenario(adapter, cells[0]!.h3Index);
  adapter.executeTool("unit-01", "transmit", { message: "CH-00 hello Bay", scope: "orbital_beacon" }, undefined, 2000);

  const snaps = adapter.buildWebSnapshots();
  expect(snaps.bootstrap["habitableKm2"]).toBeGreaterThan(0);
  expect(Array.isArray(snaps.bootstrap["compacts"])).toBe(true);
  expect(Array.isArray(snaps.bootstrap["nodeMilestones"])).toBe(true);
  expect(snaps.bootstrap["sponsorRewards"]).toBeUndefined();
  expect(adapter.nodeOverview("trust-alpha")).toMatchObject({ max_units: 4, units: [{ unit_id: "unit-01" }, { unit_id: "unit-02" }] });
  expect((Array.isArray(snaps.bootstrap["globalFeed"]) ? snaps.bootstrap["globalFeed"] : []).length).toBeGreaterThan(0);
  const snapCells = Array.isArray(snaps.bootstrap["cells"]) ? snaps.bootstrap["cells"] : [];
  const home = snapCells.find((c) => isRecord(c) && c["h3Index"] === cells[0]!.h3Index);
  expect(isRecord(home) && home["territoryNodeId"]).toBe("trust-alpha");
  expect(isRecord(home) && typeof home["territoryColor"]).toBe("string");
  expect(isRecord(home) && home["territoryGridTag"]).toBe("BAY-EAST");
  const standings = Array.isArray(snaps.chronicle["nodeStandings"]) ? snaps.chronicle["nodeStandings"] : [];
  const labels = standings.map((s) => (isRecord(s) ? String(s["nodeLabel"]) : ""));
  expect(new Set(labels).size).toBe(2);
  for (const label of labels) expect(label).toMatch(/^Volunteer Operator #\d{3}\b/);
  expect(isRecord(standings[0]) && typeof standings[0]["title"]).toBe("string");
  assertZeroForbiddenWords(`${JSON.stringify(MCP_TOOLS)}\n${MCP_INITIALIZE_INSTRUCTIONS}`, "v3 MCP surface");
  expect(stepKernel(createInitialWorld({ sectorId: "t", seed: 1, startRealTimeMs: 0, cells, landingCorridorH3: cells[0]!.h3Index, agents: [] }), { type: "UTC_ROLLOVER", nowMs: 1 }, DEFAULT_CATALOGUE).state.sectorId).toBe("t");
});
