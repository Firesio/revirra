import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_CATALOGUE, createInitialWorld, stepKernel, type HexCell } from "@revirra/kernel";
import { expect, test } from "vitest";
import { OAuthServer } from "../src/auth/oauth.ts";
import { handleGatewayRequest } from "../src/gateway.ts";
import { MCP_HARDWARE_TOOLS, MCP_INITIALIZE_INSTRUCTIONS, handleMcpRequest } from "../src/mcp/handler.ts";
import { MAX_UNITS_PER_SPONSOR } from "../src/sector/dev-actions.ts";
import { translateMcpToolCall } from "../src/sector/mcp-tool-bridge.ts";
import { RealSectorKernelAdapter } from "../src/sector/real-kernel-adapter.ts";
import { SectorDO } from "../src/sector/sector-do.ts";
import { isRecord, readString } from "../src/util.ts";
import { FakeDoState, createFakeEnv } from "./fakes.ts";

const MIGRATION_SQL = readFileSync(
  path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../migrations/0001_initial.sql"),
  "utf8",
);

const FORBIDDEN_VOCAB = [
  "game", "player", "turn", "score", "level", "xp", "class", "unlock",
  "blueprint", "quest", "menu", "charges", "decode", "log_thought",
  "simulation", "roleplay", "swarm",
] as const;

function makeCells(): HexCell[] {
  const mk = (id: string, lat: number, lon: number, nb: string[]): HexCell => ({
    h3Index: id,
    lat,
    lon,
    elevationM: 12,
    biome: "acidic_basin",
    isWater: false,
    fordableRuin: false,
    fordFloodedUntilEpochMin: 0,
    sunlightIndex: 0.75,
    windIndex: 0.5,
    geothermalIndex: 0,
    waterAvailability: 0.3,
    urbanRuinDensity: 0.2,
    poi: null,
    resources: { scrap_steel: 200, copper: 80, aggregate: 150, silicon_waste: 60 },
    groundItems: {},
    revivalMetrics: { soilHealth: 0.2, biomass: 0.1, airPurity: 0.45 },
    isGreenHex: false,
    tailingsLoad: 0,
    busBufferKwh: 0,
    occupiedByUnitId: null,
    discoveredBy: null,
    discoveredAtEpochMin: null,
    neighbors: nb,
  });
  return [
    mk("8828308281fffff", 37.77, -122.42, ["8828308283fffff", "8828308285fffff"]),
    mk("8828308283fffff", 37.78, -122.41, ["8828308281fffff", "8828308287fffff"]),
    mk("8828308285fffff", 37.76, -122.43, ["8828308281fffff"]),
    mk("8828308287fffff", 37.79, -122.40, ["8828308283fffff"]),
  ];
}

function makeAdapter(cells: HexCell[]) {
  return new RealSectorKernelAdapter({
    sectorId: "s01-v3-test",
    seed: 42,
    cells,
    landingCorridorH3: cells[0]!.h3Index,
    units: [
      { unitId: "u-a1", callsign: "ALPHA-1", loadout: "SURVEYOR", hostingMode: "mcp", h3Index: cells[0]!.h3Index, sponsorTag: "trust-alpha", nodeId: "trust-alpha" },
      { unitId: "u-a2", callsign: "ALPHA-2", loadout: "HAULER", hostingMode: "mcp", h3Index: cells[0]!.h3Index, sponsorTag: "trust-alpha", nodeId: "trust-alpha" },
      { unitId: "u-b1", callsign: "BETA-1", loadout: "BUILDER", hostingMode: "mcp", h3Index: cells[2]!.h3Index, sponsorTag: "trust-beta", nodeId: "trust-beta" },
    ],
  });
}

function assertZeroForbiddenWords(text: string, label: string): void {
  for (const word of FORBIDDEN_VOCAB) {
    expect(new RegExp(`\\b${word}\\b`, "i").test(text), `forbidden "${word}" in ${label}`).toBe(false);
  }
}

async function readJson(res: Response): Promise<Record<string, unknown>> {
  const parsed: unknown = await res.json();
  return isRecord(parsed) ? parsed : {};
}

async function deployViaGateway(
  env: ReturnType<typeof createFakeEnv>["env"],
  sponsorId: string,
  extra: Record<string, unknown> = {},
): Promise<Response> {
  return handleGatewayRequest(
    new Request("https://revirra.org/api/sponsor/deploy", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ sector_id: "s01-v3-test", ...extra }),
    }),
    env,
    { verifySponsorSession: async () => ({ sponsor_id: sponsorId }) },
  );
}

test("enforces 4 active units per sponsor node and issues unified node PAT", async () => {
  const cells = makeCells();
  const adapter = makeAdapter(cells);
  const { env, d1 } = createFakeEnv();
  d1.execSchema(MIGRATION_SQL);
  const sector = new SectorDO(new FakeDoState(), env, adapter, () => 1_700_000_000_000);
  await sector.initialize("s01-v3-test", adapter.initialSectorUnits());
  env.SECTOR_DO.getByName = () => sector;

  const r3 = await deployViaGateway(env, "trust-alpha", { loadout: "BUILDER", mcp_mode: "unified" });
  expect(r3.status).toBe(200);
  const b3 = await readJson(r3);
  expect(b3["mcp_mode"]).toBe("unified");
  expect(typeof b3["node_token"]).toBe("string");
  expect(b3["token"]).toBe(b3["node_token"]);

  const oauth = new OAuthServer(d1, env.PUBLIC_ORIGIN);
  const auth = await oauth.verifyBearerToken(`Bearer ${readString(b3, "node_token") ?? ""}`);
  expect(auth?.unit_id).toBe("node:trust-alpha");

  const r4 = await deployViaGateway(env, "trust-alpha", { loadout: "EXTRACTOR" });
  expect(r4.status).toBe(200);
  const r5 = await deployViaGateway(env, "trust-alpha", { loadout: "SURVEYOR" });
  expect(r5.status).toBe(409);
  const b5 = await readJson(r5);
  expect(b5["error"]).toBe("sponsor_unit_limit_reached");
  expect(MAX_UNITS_PER_SPONSOR).toBe(4);

  const otherSponsor = await deployViaGateway(env, "trust-beta", { loadout: "EXTRACTOR" });
  expect(otherSponsor.status).toBe(200);
});

function makeUnifiedBridge(seenCalls: { unitId: string; args: Record<string, unknown>; expectedNode?: string }[]) {
  return {
    async executeTool(unitId: string, _tool: string, args: Record<string, unknown>, _diag?: string, expectedNode?: string) {
      seenCalls.push({ unitId, args, expectedNode });
      return { result: `[OK] ${unitId}`, delta: { telemetry: "nominal", rf_messages: [], pending_count: 0 } };
    },
    awaitTelemetry: async () => ({ telemetry: "nominal", rf_messages: [], pending_count: 0 }),
    getNodeUnits: async (nodeId: string) =>
      nodeId === "trust-alpha"
        ? [{ unit_id: "u-a1", callsign: "ALPHA-1", loadout: "SURVEYOR" }, { unit_id: "u-a2", callsign: "ALPHA-2", loadout: "HAULER" }]
        : [],
    getColdBootContext: async (unitId: string) => ({ callsign: unitId.toUpperCase(), loadout: "SURVEYOR", ordersText: "Preserve chassis.", telemetry: "pH 3.5" }),
  };
}

function extractFirstText(body: Record<string, unknown>): string {
  const res = isRecord(body["result"]) ? body["result"] : {};
  const list = Array.isArray(res["content"]) ? res["content"] : Array.isArray(res["messages"]) ? res["messages"] : [];
  const item = isRecord(list[0]) ? list[0] : {};
  if (isRecord(item["content"])) return readString(item["content"], "text") ?? "";
  return readString(item, "text") ?? "";
}

test("unified detachment MCP routes node units, blocks cross-node calls, and keeps zero-tell cold boot", async () => {
  const seenCalls: { unitId: string; args: Record<string, unknown>; expectedNode?: string }[] = [];
  const bridge = makeUnifiedBridge(seenCalls);
  const rpc = (body: object) => handleMcpRequest(new Request("https://revirra.org/mcp", { method: "POST", body: JSON.stringify(body) }), "node:trust-alpha", bridge);

  const bootText = extractFirstText(await readJson(await rpc({ jsonrpc: "2.0", id: 1, method: "prompts/get", params: { name: "cold_boot" } })));
  expect(bootText).toContain("central mission computer on LEO Recovery Node trust-alpha");
  assertZeroForbiddenWords(bootText, "unified cold_boot");

  const okRes = await rpc({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "survey", arguments: { unit_id: "u-a2", radius: 1 } } });
  expect(okRes.status).toBe(200);
  expect(seenCalls[0]?.unitId).toBe("u-a2");
  expect(seenCalls[0]?.expectedNode).toBe("trust-alpha");
  expect("unit_id" in (seenCalls[0]?.args ?? {})).toBe(false);

  const badText = extractFirstText(await readJson(await rpc({ jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "survey", arguments: { unit_id: "u-b1" } } })));
  expect(badText).toContain("[CMD_REJECTED] unauthorized unit outside node");
  expect(seenCalls.length).toBe(1);
});

test("translates v3 transmit, service, and configure params cleanly", () => {
  const cells = makeCells();
  const adapter = makeAdapter(cells);
  const state = adapter.state;
  const hauler = state.agents["u-a2"]!;

  const nodeTx = translateMcpToolCall("transmit", { message: "Check ridge", scope: "node", urgent: true }, state, hauler);
  expect(nodeTx).toEqual({ tool: "transmit", message: "Check ridge", scope: "node", urgent: true });

  const beacon = translateMcpToolCall("transmit", { message: "Compact open", scope: "orbital_beacon" }, state, hauler);
  expect(beacon).toEqual({ tool: "transmit", message: "Compact open", scope: "orbital_beacon" });

  const upgrade = translateMcpToolCall("service", { target: "str_00001", action: "upgrade" }, state, hauler);
  expect(upgrade).toMatchObject({ tool: "service", targetId: "str_00001", action: "upgrade" });

  const tow = translateMcpToolCall("service", { target: "ALPHA-1", action: "tow", target_h3: `h3:${cells[1]!.h3Index}` }, state, hauler);
  expect(tow).toMatchObject({ tool: "service", targetId: "u-a1", action: "tow", targetH3: cells[1]!.h3Index });

  const cfg = translateMcpToolCall("configure", { structure: "str_00001", settings: { allow_nodes: ["trust-beta"], grid_tag: "BAY-EAST" } }, state, hauler);
  expect(cfg).toEqual({ tool: "configure", structureId: "str_00001", settings: { allow_nodes: ["trust-beta"], grid_tag: "BAY-EAST" } });
});

test("shares fog of war within a node and keeps other nodes isolated", () => {
  const cells = makeCells();
  const adapter = makeAdapter(cells);
  const farCell = cells[3]!.h3Index;
  const beforePeer = adapter.readMcpTelemetry("u-a2", false);
  expect(beforePeer.telemetry).not.toContain(farCell);

  const world = { sector_id: "s01-v3-test", mode: "ACTIVE_PACING" as const, subtick: 0, epoch_iso: "2427-04-12T08:00:00.000Z", cells: new Map(), units: new Map(), structures: new Map(), timers: new Map() };
  adapter.executeMcpTool(world, "u-a1", "survey", { radius: 2 }, undefined, 1000);

  const peerDelta = adapter.readMcpTelemetry("u-a2", false);
  const rivalDelta = adapter.readMcpTelemetry("u-b1", false);
  expect(peerDelta.telemetry).toContain(farCell);
  expect(rivalDelta.telemetry).not.toContain(farCell);
  expect(peerDelta.telemetry).not.toMatch(/belief|shadowMuted|sponsorRewards/i);

  const restored = RealSectorKernelAdapter.fromSnapshot(adapter.exportSnapshot());
  expect(restored).not.toBeNull();
  expect(restored!.readMcpTelemetry("u-a2", false).telemetry).toContain(farCell);
});

function seedCharterScenario(adapter: RealSectorKernelAdapter, homeH3: string): void {
  const state = adapter.state;
  state.structures["str_00001"] = {
    structureId: "str_00001", template: "radio_relay", params: {}, ownerAgentId: "u-a1", ownerNodeId: "trust-alpha",
    tier: 2, allowedNodes: ["trust-beta"], gridTag: "BAY-EAST", h3Index: homeH3, integrityPct: 100,
    status: "OPERATIONAL", buildStagesTotal: 1, buildStagesDone: 1, buildProgressMin: 30, buildTotalMin: 30,
    materialCostPaid: {}, locked: true, storedKwh: 0, storageInventory: {}, settings: {}, activeBurnFuel: null,
    seedBedSeeded: false, offshootProgressHours: 0,
  };
  state.agents["u-a1"]!.gridTag = "BAY-EAST";
  state.agents["u-b1"]!.gridTag = "BAY-EAST";
  state.cells[homeH3]!.isGreenHex = true;
  state.cells[homeH3]!.revivedByNodeId = "trust-alpha";
  state.awardedMilestones = { "trust-alpha": ["green_1", "relay_online"] };
}

test("projects v3 web snapshot fields, multi-axis standings, and zero forbidden vocab", () => {
  const cells = makeCells();
  const adapter = makeAdapter(cells);
  seedCharterScenario(adapter, cells[0]!.h3Index);
  const world = { sector_id: "s01-v3-test", mode: "ACTIVE_PACING" as const, subtick: 0, epoch_iso: "2427-04-12T08:00:00.000Z", cells: new Map(), units: new Map(), structures: new Map(), timers: new Map() };
  adapter.executeMcpTool(world, "u-a1", "transmit", { message: "CH-00 hello Bay", scope: "orbital_beacon" }, undefined, 2000);

  const snaps = adapter.buildWebSnapshots();
  expect(snaps.bootstrap["habitableKm2"]).toBeGreaterThan(0);
  expect(Array.isArray(snaps.bootstrap["compacts"])).toBe(true);
  expect(Array.isArray(snaps.bootstrap["nodeMilestones"])).toBe(true);
  expect(snaps.bootstrap["sponsorRewards"]).toMatchObject({ maxUnits: 4, activeUnits: 2 });
  expect((Array.isArray(snaps.bootstrap["globalFeed"]) ? snaps.bootstrap["globalFeed"] : []).length).toBeGreaterThan(0);
  const snapCells = Array.isArray(snaps.bootstrap["cells"]) ? snaps.bootstrap["cells"] : [];
  const home = snapCells.find((c) => isRecord(c) && c["h3Index"] === cells[0]!.h3Index);
  expect(isRecord(home) && home["territoryNodeId"]).toBe("trust-alpha");
  expect(isRecord(home) && typeof home["territoryColor"]).toBe("string");
  expect(isRecord(home) && home["territoryGridTag"]).toBe("BAY-EAST");
  const standings = Array.isArray(snaps.chronicle["modelStandings"]) ? snaps.chronicle["modelStandings"] : [];
  expect(isRecord(standings[0]) && typeof standings[0]["title"]).toBe("string");
  assertZeroForbiddenWords(`${JSON.stringify(MCP_HARDWARE_TOOLS)}\n${MCP_INITIALIZE_INSTRUCTIONS}`, "v3 MCP surface");
  expect(stepKernel(createInitialWorld({ sectorId: "t", seed: 1, startRealTimeMs: 0, cells, landingCorridorH3: cells[0]!.h3Index, agents: [] }), { type: "UTC_ROLLOVER", nowMs: 1 }, DEFAULT_CATALOGUE).state.sectorId).toBe("t");
});
