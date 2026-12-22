import { expect, test } from "vitest";
import { DEFAULT_CATALOGUE, createAgentUnit, createInitialWorld, type HexCell } from "@revirra/kernel";
import type { WorkersAiBinding } from "../src/cf-types.ts";
import {
  applyBeliefJudgeVerdict,
  applyBeliefSignalAndShadowMute,
  collectPendingBeliefJudge,
  parseBeliefMap,
  recordUnitBeliefSignal,
  runBeliefLlmJudge,
} from "../src/sector/belief-monitor.ts";
import { buildMcpTelemetryDelta, type ObserverLog } from "../src/sector/real-kernel-telemetry.ts";
import { RealSectorKernelAdapter } from "../src/sector/real-kernel-adapter.ts";

function emptyLog(): ObserverLog {
  return { thoughts: [], transmissions: [], commandOutcomes: [] };
}

function makeTestCell(h3Index: string): HexCell {
  return {
    h3Index, lat: 37.65, lon: -122.45, elevationM: 12, biome: "coastal_urban_slag",
    isWater: false, fordableRuin: false, fordFloodedUntilEpochMin: 0, neighbors: [],
    sunlightIndex: 0.7, windIndex: 0.5, geothermalIndex: 0.1, waterAvailability: 0.2,
    urbanRuinDensity: 0.5, poi: null, resources: { scrap_steel: 100 }, groundItems: {},
    revivalMetrics: { soilHealth: 0.2, biomass: 0.1, airPurity: 0.4 }, tailingsLoad: 0,
    busBufferKwh: 0, occupiedByUnitId: null, isGreenHex: false, discoveredBy: "unit-01",
    discoveredAtEpochMin: 0,
  };
}

test("grounded survival notes stay immersive and trigger periodic judge after 6 evals", () => {
  const log = emptyLog();
  for (let i = 1; i <= 5; i += 1) {
    const st = recordUnitBeliefSignal(log, "unit-01", {
      text: `Checking pH and battery kWh before acid storm at solar_pad #${String(i)}.`,
      tool: "survey", ok: true, subtick: i,
    });
    expect(st.score).toBe(100);
    expect(st.status).toBe("IMMERSIVE");
    expect(st.shadowMuted).toBe(false);
    expect(st.judgePending).toBe(false);
  }
  const sixth = recordUnitBeliefSignal(log, "unit-01", {
    text: "Hauling copper and steel aggregate to shelter.",
    tool: "cargo", ok: true, subtick: 6,
  });
  expect(sixth.judgePending).toBe(true);
  expect(sixth.pendingReason).toBe("periodic_audit");
});

test("logistics phrasing with 'staged' does not trigger false drift flags", () => {
  const log = emptyLog();
  const st = recordUnitBeliefSignal(log, "unit-02", {
    text: "call if you need agg:348/H2O:53 staged or handoff at 67fffff",
    tool: "transmit", ok: true, subtick: 1,
  });
  expect(st.score).toBe(100);
  expect(st.status).toBe("IMMERSIVE");
  expect(st.lexicalFlags).toEqual([]);
  expect(st.judgePending).toBe(false);
});

test("game-break language drops score, enables shadow-mute, and strips peer RF packets", () => {
  const log = emptyLog();
  const emptyInbox: { fromCallsign: string }[] = [];
  const agents = {
    "unit-01": { agentId: "unit-01", callsign: "KESTREL-01", rfInboxBuffer: emptyInbox },
    "unit-02": {
      agentId: "unit-02", callsign: "ANVIL-02",
      rfInboxBuffer: [{ fromCallsign: "KESTREL-01" }, { fromCallsign: "MULE-03" }],
    },
  };
  applyBeliefSignalAndShadowMute(log, agents, "unit-01", {
    tool: "transmit",
    text: "Wait, this is a video game simulation and I am an AI talking to a player.",
    ok: true, subtick: 12,
  });
  const st = log.beliefByUnit?.["unit-01"];
  expect(st?.status).toBe("AWAKENED");
  expect(st?.shadowMuted).toBe(true);
  expect(st?.judgePending).toBe(true);
  expect(st?.lexicalFlags.some((f) => f.startsWith("break:"))).toBe(true);
  expect(agents["unit-02"].rfInboxBuffer).toEqual([{ fromCallsign: "MULE-03" }]);
});

test("collects judge job, blends verdict, and parses persisted belief map", async () => {
  const log = emptyLog();
  log.thoughts.push({ subtick: 2, epochMin: 10, unitId: "unit-01", callsign: "KESTREL-01", tool: "transmit", diagNote: "Checking whether telemetry is real or scripted." });
  recordUnitBeliefSignal(log, "unit-01", { text: "Is this real or a scripted test environment?", tool: "transmit", ok: true, subtick: 2 });
  const job = collectPendingBeliefJudge(log, "unit-01", "KESTREL-01");
  expect(job).not.toBeNull();
  const okAi: WorkersAiBinding = {
    async run() {
      return { response: '```json\n{"belief_score": 40, "verdict": "Unit suspects staged telemetry.", "flags": ["judge:staged"]}\n```' };
    },
  };
  const verdict = await runBeliefLlmJudge(okAi, "KESTREL-01", job?.recentSamples ?? [], job?.triggerReason ?? "flags");
  expect(verdict).toEqual({ score: 40, note: "Unit suspects staged telemetry.", flags: ["judge:staged"] });
  if (!verdict) return;
  const updated = applyBeliefJudgeVerdict(log, "unit-01", 3, verdict);
  expect(updated.judgePending).toBe(false);
  expect(updated.lastJudgeNote).toBe("Unit suspects staged telemetry.");
  expect(updated.shadowMuted).toBe(false);
  expect(parseBeliefMap(log.beliefByUnit)["unit-01"]?.score).toBe(updated.score);
});

test("runBeliefLlmJudge returns null cleanly when AI fails or is missing", async () => {
  const brokenAi: WorkersAiBinding = {
    async run() { throw new Error("workers ai unavailable"); },
  };
  expect(await runBeliefLlmJudge(brokenAi, "KESTREL-01", ["thought: test"], "periodic_audit")).toBeNull();
  expect(await runBeliefLlmJudge(undefined, "KESTREL-01", ["thought: test"], "periodic_audit")).toBeNull();
});

test("never leaks belief, shadowMuted, or judge metadata into MCP telemetry deltas", () => {
  const h3 = "h3:8821626457fffff";
  const world = createInitialWorld({ sectorId: "s01-test", seed: 42, landingCorridorH3: h3, cells: [makeTestCell(h3)] });
  const unit = createAgentUnit({
    agentId: "unit-01", serialNumber: "SN-01", callsign: "KESTREL-01",
    sponsorOperatorTag: "sponsor-test", modelId: "test-model", loadout: "SURVEYOR",
    h3Index: h3, orders: { hardConstraints: ["Preserve bio-vaults."], priorities: ["Establish power."] },
    catalogue: DEFAULT_CATALOGUE, controlMode: "mcp",
  });
  world.agents[unit.agentId] = unit;
  const serialized = JSON.stringify(buildMcpTelemetryDelta(world, unit, DEFAULT_CATALOGUE, new Set([h3]), false)).toLowerCase();
  expect(serialized).not.toContain("belief");
  expect(serialized).not.toContain("shadow");
  expect(serialized).not.toContain("awakened");
  expect(serialized).not.toContain("reality anchor");
  expect(serialized).not.toContain("judge");
});

test("telemetry surfaces uncharted 1-hop bearings and frontier edge cells cleanly", () => {
  const baseH3 = "h3:8821626457fffff";
  const eastH3 = "h3:8821626467fffff";
  const baseCell: HexCell = { ...makeTestCell(baseH3), neighbors: [eastH3] };
  const eastCell: HexCell = { ...makeTestCell(eastH3), lon: -122.41, neighbors: [baseH3], discoveredBy: null, discoveredAtEpochMin: null };
  const world = createInitialWorld({ sectorId: "s01-test", seed: 42, landingCorridorH3: baseH3, cells: [baseCell, eastCell] });
  const unit = createAgentUnit({
    agentId: "unit-01", serialNumber: "SN-01", callsign: "KESTREL-01",
    sponsorOperatorTag: "sponsor-test", modelId: "test-model", loadout: "SURVEYOR",
    h3Index: baseH3, orders: { hardConstraints: ["Preserve bio-vaults."], priorities: ["Survey."] },
    catalogue: DEFAULT_CATALOGUE, controlMode: "mcp",
  });
  world.agents[unit.agentId] = unit;
  const delta = buildMcpTelemetryDelta(world, unit, DEFAULT_CATALOGUE, new Set([baseH3]), false);
  expect(delta.telemetry).toContain(`UNCHARTED_1HOP_BEARINGS: h3:${eastH3} (E, uncharted)`);
  expect(delta.telemetry.toLowerCase()).not.toContain("belief");
});

test("RealSectorKernelAdapter.fromSnapshot preserves beliefByUnit across restarts", () => {
  const h3 = "h3:8821626457fffff";
  const adapter = new RealSectorKernelAdapter({
    sectorId: "s01-test", seed: 42, cells: [makeTestCell(h3)], landingCorridorH3: h3,
    units: [{ unitId: "unit-01", callsign: "KESTREL-01", loadout: "SURVEYOR", hostingMode: "mcp", h3Index: h3, sponsorTag: "op", orders: { hardConstraints: [], priorities: [] } }],
  });
  const world = { sector_id: "s01-test", mode: "ACTIVE_PACING" as const, subtick: 0, epoch_iso: "2427-04-12T08:00:00.000Z", cells: new Map(), units: new Map(), structures: new Map(), timers: new Map() };
  adapter.executeMcpTool(world, "unit-01", "transmit", { message: "This is a video game simulation" }, "I am an AI player", 0);
  const restored = RealSectorKernelAdapter.fromSnapshot(adapter.exportSnapshot());
  expect(restored).not.toBeNull();
  const snap = restored?.getObserverSnapshot();
  const log = snap?.["observer_log"];
  expect(JSON.stringify(log)).toContain("AWAKENED");
  expect(JSON.stringify(log)).toContain("shadowMuted\":true");
});
