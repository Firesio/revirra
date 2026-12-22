import { expect, test } from "vitest";
import { MCP_TOOLS } from "../src/mcp/catalog-tools.ts";
import { MCP_INITIALIZE_INSTRUCTIONS } from "../src/mcp/instructions.ts";
import { MAX_UNITS_PER_NODE } from "../src/world/chassis.ts";
import type { WorldKernel } from "../src/world/world-kernel.ts";
import { translateMcpToolCall } from "../src/world/mcp-tool-bridge.ts";
import { projectGround } from "../src/world/web-ground.ts";
import { buildWorldSnapshot } from "../src/world/web-world.ts";
import { isRecord } from "../src/util.ts";
import { FORBIDDEN_VOCAB, HOME_H3, NEAR_H3, START_MS, bootWorld, deploy, emptyKernel, savedKernel } from "./world-fixtures.ts";

/** `unit-01`/`unit-02` belong to trust-alpha, `unit-03` to trust-beta; all at the landing hex. */
function makeAdapter(): WorldKernel {
  const kernel = emptyKernel();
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
  const kernel = makeAdapter();
  const add = () => kernel.deploy("trust-alpha", { loadout: "EXTRACTOR" }, HOME_H3, START_MS);
  expect(add()).toMatchObject({ ok: true });
  expect(add()).toMatchObject({ ok: true });
  expect(add()).toMatchObject({ ok: false, error: "unit_limit_reached", status: 409 });
  expect(MAX_UNITS_PER_NODE).toBe(4);

  kernel.state.agents["unit-01"]!.lifecycleState = "DESTROYED";
  kernel.state.timers.push({ timerId: "tmr_rebuild", kind: "FOUNDRY_REBUILD", dueRealMs: START_MS + 3_600_000, agentId: "unit-01" });
  expect(add()).toMatchObject({ ok: false, error: "unit_limit_reached" });
});

test("translates v3 transmit, service, and configure params cleanly", () => {
  const adapter = makeAdapter();
  const state = adapter.state;
  const hauler = state.agents["unit-02"]!;

  const nodeTx = translateMcpToolCall("transmit", { message: "Check ridge", scope: "node", urgent: true }, state, hauler);
  expect(nodeTx).toEqual({ tool: "transmit", message: "Check ridge", scope: "node", urgent: true });

  const beacon = translateMcpToolCall("transmit", { message: "Compact open", scope: "orbital_beacon" }, state, hauler);
  expect(beacon).toEqual({ tool: "transmit", message: "Compact open", scope: "orbital_beacon" });

  const upgrade = translateMcpToolCall("service", { target: "str_00001", action: "upgrade" }, state, hauler);
  expect(upgrade).toMatchObject({ tool: "service", targetId: "str_00001", action: "upgrade" });

  const tow = translateMcpToolCall("service", { target: "ALPHA-1", action: "tow", target_h3: `h3:${NEAR_H3}` }, state, hauler);
  expect(tow).toMatchObject({ tool: "service", targetId: "unit-01", action: "tow", targetH3: NEAR_H3 });

  const cfg = translateMcpToolCall("configure", { structure: "str_00001", settings: { allow_nodes: ["trust-beta"], grid_tag: "BAY-EAST" } }, state, hauler);
  expect(cfg).toEqual({ tool: "configure", structureId: "str_00001", settings: { allow_nodes: ["trust-beta"], grid_tag: "BAY-EAST" } });
});

test("chassis of one node share their charts and other nodes learn nothing", () => {
  const adapter = makeAdapter();
  const uncharted = (unitId: string) => /UNCHARTED: (.*)/.exec(adapter.readTelemetry(unitId).telemetry)?.[1];
  for (const unitId of ["unit-02", "unit-03"]) expect(uncharted(unitId)).toContain("h3:");
  adapter.executeTool("unit-01", "survey", { radius: 2 }, undefined, START_MS);
  expect(uncharted("unit-02")).toMatch(/^beyond h3:/);
  adapter.briefing("unit-03");
  expect(uncharted("unit-03")).toContain("h3:");
  expect(adapter.readTelemetry("unit-02").telemetry).not.toMatch(/belief|shadowMuted/i);

  const { doState } = bootWorld(adapter);
  expect(savedKernel(doState).viewer().charted).toEqual(adapter.viewer().charted);
});

function seedCharterScenario(adapter: WorldKernel, homeH3: string): void {
  const state = adapter.state;
  state.structures["str_00001"] = {
    structureId: "str_00001", template: "radio_relay", ownerAgentId: "unit-01", ownerNodeId: "trust-alpha",
    tier: 2, allowedNodes: ["trust-beta"], gridTag: "BAY-EAST", h3Index: homeH3, integrityPct: 100,
    status: "OPERATIONAL", buildStagesTotal: 1, buildStagesDone: 1, buildProgressMin: 30, buildTotalMin: 30,
    materialCostPaid: {}, locked: true, storedKwh: 0, storageInventory: {}, activeBurnFuel: null,
    seedBedSeeded: false, offshootProgressHours: 0,
  };
  state.agents["unit-01"]!.gridTag = "BAY-EAST";
  state.agents["unit-03"]!.gridTag = "BAY-EAST";
  state.cells[homeH3]!.isGreenHex = true;
  state.cells[homeH3]!.revivedByNodeId = "trust-alpha";
  state.awardedMilestones = { "trust-alpha": [{ id: "green_1", epochMin: 60 }, { id: "relay_online", epochMin: 90 }] };
}

test("projects v3 web snapshot fields, multi-axis standings, and zero forbidden vocab", () => {
  const adapter = makeAdapter();
  seedCharterScenario(adapter, HOME_H3);
  adapter.executeTool("unit-01", "transmit", { message: "CH-00 hello Bay", scope: "orbital_beacon" }, undefined, 2000);

  const snapshot = buildWorldSnapshot(adapter.viewer());
  expect(snapshot["habitableKm2"]).toBeGreaterThan(0);
  expect(Array.isArray(snapshot["compacts"])).toBe(true);
  expect(Array.isArray(snapshot["nodeMilestones"])).toBe(true);
  expect(snapshot["sponsorRewards"]).toBeUndefined();
  expect(adapter.nodeOverview("trust-alpha")).toMatchObject({ max_units: 4, units: [{ unit_id: "unit-01" }, { unit_id: "unit-02" }] });
  expect((Array.isArray(snapshot["globalFeed"]) ? snapshot["globalFeed"] : []).length).toBeGreaterThan(0);
  const home = adapter.state.cells[HOME_H3];
  expect(home && projectGround(adapter.state, [home])).toMatchObject([{ territoryNodeId: "trust-alpha", territoryColor: expect.any(String), structures: [{ gridTag: "BAY-EAST" }] }]);
  const standings = isRecord(snapshot["chronicle"]) && Array.isArray(snapshot["chronicle"]["nodeStandings"]) ? snapshot["chronicle"]["nodeStandings"] : [];
  const labels = standings.map((s) => (isRecord(s) ? String(s["nodeLabel"]) : ""));
  expect(new Set(labels).size).toBe(2);
  for (const label of labels) expect(label).toMatch(/^Volunteer Operator #\d{3}\b/);
  expect(isRecord(standings[0]) && typeof standings[0]["title"]).toBe("string");
  assertZeroForbiddenWords(`${JSON.stringify(MCP_TOOLS)}\n${MCP_INITIALIZE_INSTRUCTIONS}`, "v3 MCP surface");
});
