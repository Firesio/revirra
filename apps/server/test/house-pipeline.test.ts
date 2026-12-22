import { DEFAULT_CATALOGUE, IDLE_REWAKE_MS, runWakeEvaluationSystem, type HexCell } from "@revirra/kernel";
import { expect, test } from "vitest";
import type { WakeQueuePayload, WorkersAiBinding } from "../src/cf-types.ts";
import { DEFAULT_HOUSE_MODEL, runHouseAgentInference } from "../src/runner/ai-gateway.ts";
import { handleWakeQueueBatch } from "../src/runner/queue-consumer.ts";
import { RealSectorKernelAdapter } from "../src/sector/real-kernel-adapter.ts";
import { SectorDO } from "../src/sector/sector-do.ts";
import { isRecord } from "../src/util.ts";
import { FakeDoState, createFakeEnv } from "./fakes.ts";

function makeCells(): HexCell[] {
  const home = "8821626457fffff";
  const east = "8821626455fffff";
  const base = {
    elevationM: 25,
    biome: "sulfate_hardpan",
    isWater: false,
    fordableRuin: false,
    fordFloodedUntilEpochMin: 0,
    sunlightIndex: 0.9,
    windIndex: 0.7,
    geothermalIndex: 0.1,
    waterAvailability: 0.2,
    urbanRuinDensity: 0.5,
    poi: null,
    groundItems: {},
    revivalMetrics: { soilHealth: 0.1, biomass: 0.05, airPurity: 0.4 },
    tailingsLoad: 0,
    busBufferKwh: 0,
    occupiedByUnitId: null,
    isGreenHex: false,
    discoveredBy: null,
    discoveredAtEpochMin: null,
  };
  return [
    { ...base, h3Index: home, lat: 37.77, lon: -122.41, neighbors: [east], resources: { scrap_steel: 240, copper: 60 } },
    { ...base, h3Index: east, lat: 37.77, lon: -122.40, neighbors: [home], resources: { silicon_waste: 120 } },
  ];
}

function makePayload(overrides?: Partial<WakeQueuePayload>): WakeQueuePayload {
  return {
    sector_id: "s01-sf-bay",
    unit_id: "unit-01",
    wake_nonce: "unit-01:1:100",
    model: DEFAULT_HOUSE_MODEL,
    system_prompt: "ARCHIVE-27",
    telemetry: "POSITION: 37.77, -122.41",
    rf_inbox: [],
    tools: [
      { name: "survey", description: "Sweep cells", parameters: { type: "object", properties: { radius: { type: "integer" } } } },
      { name: "navigate", description: "Drive", parameters: { type: "object", properties: { target_h3: { type: "string" } } } },
    ],
    max_tokens: 512,
    estimated_tokens: 600,
    ...overrides,
  };
}

test("runHouseAgentInference falls back without gateway options and parses OpenAI tool_calls", async () => {
  const seenOptions: unknown[] = [];
  const ai: WorkersAiBinding = {
    async run(_model, _input, options) {
      seenOptions.push(options);
      if (options) {
        throw new Error("gateway_not_found");
      }
      return {
        choices: [
          {
            message: {
              content: "",
              tool_calls: [
                {
                  id: "call_1",
                  type: "function",
                  function: {
                    name: "survey",
                    arguments: JSON.stringify({ radius: 1, diag_note: "Sweep eastern sector for silicon." }),
                  },
                },
              ],
            },
          },
        ],
        usage: { prompt_tokens: 180, completion_tokens: 45 },
      };
    },
  };
  const out = await runHouseAgentInference(ai, "revirra-dev", makePayload());
  expect(seenOptions.length).toBe(2);
  expect(seenOptions[0]).toBeDefined();
  expect(seenOptions[1]).toBeUndefined();
  expect(out.thought).toBe("Sweep eastern sector for silicon.");
  expect(out.tool_calls).toEqual([
    { id: "call_1", name: "survey", arguments: { radius: 1, diag_note: "Sweep eastern sector for silicon." } },
  ]);
  expect(out.actual_tokens).toBe(225);
});

test("runHouseAgentInference extracts JSON tool call embedded in text response", async () => {
  const ai: WorkersAiBinding = {
    async run() {
      return {
        response: 'Checking ridge. {"name":"navigate","arguments":{"target_h3":"8821626455fffff","diag_note":"Move east."}}',
      };
    },
  };
  const out = await runHouseAgentInference(ai, "revirra-dev", makePayload());
  expect(out.tool_calls).toEqual([
    { id: "ai_0", name: "navigate", arguments: { target_h3: "8821626455fffff", diag_note: "Move east." } },
  ]);
  expect(out.actual_tokens).toBe(600);
});

test("runHouseAgentInference unwraps double-encoded Granite 4.0 function arguments", async () => {
  const ai: WorkersAiBinding = {
    async run() {
      return {
        choices: [
          {
            message: {
              content: null,
              tool_calls: [
                {
                  id: "chatcmpl-tool-1",
                  type: "function",
                  function: {
                    name: "survey",
                    arguments: JSON.stringify(JSON.stringify({ radius: 1, diag_note: "Scan NE bearing." })),
                  },
                },
              ],
            },
          },
        ],
        usage: { prompt_tokens: 4100, completion_tokens: 47 },
      };
    },
  };
  const out = await runHouseAgentInference(ai, "revirra-dev", makePayload());
  expect(out.tool_calls).toEqual([
    { id: "chatcmpl-tool-1", name: "survey", arguments: { radius: 1, diag_note: "Scan NE bearing." } },
  ]);
  expect(out.thought).toBe("Scan NE bearing.");
  expect(out.actual_tokens).toBe(4147);
});

function setupHouseSectorTest(clock: number) {
  const doState = new FakeDoState();
  const { env, sentQueue } = createFakeEnv();
  env.AI = {
    async run() {
      return {
        response: "Sweeping hardpan ridge for silicon_waste; pH 3.3 nominal.",
        tool_calls: [{ id: "tc_nav", name: "navigate", arguments: { target_h3: "8821626455fffff", diag_note: "Survey east cell." } }],
        usage: { prompt_tokens: 200, completion_tokens: 40 },
      };
    },
  };
  const adapter = new RealSectorKernelAdapter({
    sectorId: "s01-sf-bay",
    seed: 7,
    cells: makeCells(),
    landingCorridorH3: "8821626457fffff",
    units: [
      { unitId: "unit-01", callsign: "KESTREL-01", loadout: "SURVEYOR", hostingMode: "mcp", h3Index: "8821626457fffff", sponsorTag: "op-1" },
    ],
    startRealTimeMs: clock,
  });
  const sector = new SectorDO(doState, env, adapter, () => clock);
  env.SECTOR_DO = { getByName: () => ({ fetch: (req) => sector.fetch(req) }) };
  return { env, sentQueue, adapter, sector };
}

test("SectorDO alarm -> WAKE_QUEUE -> queue consumer -> submitTurnResult records thoughts and belief", async () => {
  const { env, sentQueue, adapter, sector } = setupHouseSectorTest(1_700_000_000_000);
  await sector.initialize("s01-sf-bay", adapter.initialSectorUnits());
  const switchRes = await sector.fetch(new Request("https://sector.internal/rpc/dev-event", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ kind: "set_hosting_mode", hosting_mode: "house" }),
  }));
  expect(switchRes.status).toBe(200);

  await sector.alarm();
  expect(sentQueue.length).toBe(1);
  const queued = sentQueue[0];
  expect(queued).toBeDefined();
  if (!queued) return;
  expect(queued.telemetry).toContain("LOCAL_DEPOSITS:");
  expect(queued.telemetry).toContain("MISSION_ORDERS");
  expect(queued.tools.some((t) => t.name === "await_telemetry")).toBe(false);

  let acked = 0;
  await handleWakeQueueBatch(
    { queue: "revirra-wake-dev", messages: [{ id: "m1", body: queued, attempts: 1, ack: () => void (acked += 1), retry: () => undefined }] },
    env,
    { random: () => 0, log: () => undefined },
  );
  expect(acked).toBe(1);
  expect(adapter.state.agents["unit-01"]?.taskQueue[0]?.input.tool).toBe("navigate");
  const snap = adapter.getObserverSnapshot();
  const obsLog = isRecord(snap["observer_log"]) ? snap["observer_log"] : undefined;
  const thoughts = Array.isArray(obsLog?.["thoughts"]) ? obsLog["thoughts"] : [];
  const beliefByUnit = isRecord(obsLog?.["beliefByUnit"]) ? obsLog["beliefByUnit"] : undefined;
  const unitBelief = isRecord(beliefByUnit?.["unit-01"]) ? beliefByUnit["unit-01"] : undefined;
  expect(thoughts.length).toBeGreaterThan(0);
  expect(unitBelief?.["score"]).toBe(100);
});

test("IDLE_REWAKE_MS re-wakes idle house unit while skipping mcp, standby, and fresh units", () => {
  const baseMs = 1_700_000_000_000;
  const adapter = new RealSectorKernelAdapter({
    sectorId: "s01-sf-bay",
    seed: 9,
    cells: makeCells(),
    landingCorridorH3: "8821626457fffff",
    units: [
      { unitId: "u-house", callsign: "HOUSE-01", loadout: "SURVEYOR", hostingMode: "house", h3Index: "8821626457fffff", sponsorTag: "op-1" },
      { unitId: "u-mcp", callsign: "MCP-02", loadout: "EXTRACTOR", hostingMode: "mcp", h3Index: "8821626457fffff", sponsorTag: "op-1" },
      { unitId: "u-standby", callsign: "STBY-03", loadout: "HAULER", hostingMode: "house", h3Index: "8821626457fffff", sponsorTag: "op-1" },
      { unitId: "u-fresh", callsign: "FRESH-04", loadout: "BUILDER", hostingMode: "house", h3Index: "8821626457fffff", sponsorTag: "op-1" },
    ],
    startRealTimeMs: baseMs,
  });
  const state = adapter.state;
  for (const agent of Object.values(state.agents)) {
    agent.pendingWakeTriggers = [];
  }
  const uHouse = state.agents["u-house"];
  const uMcp = state.agents["u-mcp"];
  const uStandby = state.agents["u-standby"];
  const uFresh = state.agents["u-fresh"];
  if (!uHouse || !uMcp || !uStandby || !uFresh) throw new Error("missing test units");
  uHouse.lastWakeMs = baseMs;
  uMcp.lastWakeMs = baseMs;
  uStandby.lastWakeMs = baseMs;
  uStandby.standbyMode = "sealed";
  uFresh.lastWakeMs = 0;

  const decisions = runWakeEvaluationSystem(state, baseMs + IDLE_REWAKE_MS + 1_000, DEFAULT_CATALOGUE, []);
  expect(decisions.map((d) => d.agentId)).toEqual(["u-house"]);
});
