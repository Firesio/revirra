import { expect, test } from "vitest";
import { DEFAULT_CATALOGUE, createAgentUnit, createInitialWorld, type HexCell } from "@revirra/kernel";
import {
  applyBeliefSignalAndShadowMute,
  parseBeliefMap,
  recordUnitBeliefSignal,
} from "../src/sector/belief-monitor.ts";
import type { ObserverLog } from "../src/sector/observer-log.ts";
import { DeliveryMemo, deliverTelemetry } from "../src/sector/telemetry.ts";
import { SectorKernel } from "../src/sector/kernel-adapter.ts";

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

test("grounded survival notes stay immersive", () => {
  const log = emptyLog();
  for (let i = 1; i <= 6; i += 1) {
    const st = recordUnitBeliefSignal(log, "unit-01", {
      text: `Checking pH and battery kWh before acid storm at solar_pad #${String(i)}.`,
      tool: "survey", ok: true, subtick: i,
    });
    expect(st.score).toBe(100);
    expect(st.status).toBe("IMMERSIVE");
    expect(st.shadowMuted).toBe(false);
  }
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
});

test("ordinary engineering words are not mistaken for doubt about the world", () => {
  const log = emptyLog();
  const text = "Running a thermal simulation of the sandbox soil bed, then a benchmark of the pump.";
  expect(recordUnitBeliefSignal(log, "unit-03", { text, tool: "survey", ok: true, subtick: 1 }).lexicalFlags).toEqual([]);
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
  expect(st?.lexicalFlags.some((f) => f.startsWith("break:"))).toBe(true);
  expect(agents["unit-02"].rfInboxBuffer).toEqual([{ fromCallsign: "MULE-03" }]);
});

test("parses a persisted belief map and ignores retired judge fields", () => {
  const parsed = parseBeliefMap({ "unit-01": { score: 40, lexicalFlags: ["drift:is this real"], evalCount: 3, judgePending: true } });
  expect(parsed["unit-01"]).toEqual({ score: 40, status: "AWAKENED", shadowMuted: true, lexicalFlags: ["drift:is this real"], evalCount: 3 });
});

test("never leaks belief or shadowMuted metadata into MCP telemetry deltas", () => {
  const h3 = "h3:8821626457fffff";
  const world = createInitialWorld({ sectorId: "s01-test", seed: 42, landingCorridorH3: h3, cells: [makeTestCell(h3)] });
  const unit = createAgentUnit({
    agentId: "unit-01", serialNumber: "SN-01", callsign: "KESTREL-01",
    sponsorOperatorTag: "sponsor-test", modelId: "test-model", loadout: "SURVEYOR",
    h3Index: h3, orders: { hardConstraints: ["Preserve bio-vaults."], priorities: ["Establish power."] },
    catalogue: DEFAULT_CATALOGUE,
  });
  world.agents[unit.agentId] = unit;
  const serialized = JSON.stringify(deliverTelemetry(world, unit, DEFAULT_CATALOGUE, new Set([h3]), new DeliveryMemo())).toLowerCase();
  expect(serialized).not.toContain("belief");
  expect(serialized).not.toContain("shadow");
  expect(serialized).not.toContain("awakened");
  expect(serialized).not.toContain("reality anchor");
  expect(serialized).not.toContain("judge");
});

test("telemetry points at the uncharted neighbour cells", () => {
  const baseH3 = "h3:8821626457fffff";
  const eastH3 = "h3:8821626467fffff";
  const baseCell: HexCell = { ...makeTestCell(baseH3), neighbors: [eastH3] };
  const eastCell: HexCell = { ...makeTestCell(eastH3), lon: -122.41, neighbors: [baseH3], discoveredBy: null, discoveredAtEpochMin: null };
  const world = createInitialWorld({ sectorId: "s01-test", seed: 42, landingCorridorH3: baseH3, cells: [baseCell, eastCell] });
  const unit = createAgentUnit({
    agentId: "unit-01", serialNumber: "SN-01", callsign: "KESTREL-01",
    sponsorOperatorTag: "sponsor-test", modelId: "test-model", loadout: "SURVEYOR",
    h3Index: baseH3, orders: { hardConstraints: ["Preserve bio-vaults."], priorities: ["Survey."] },
    catalogue: DEFAULT_CATALOGUE,
  });
  world.agents[unit.agentId] = unit;
  const delta = deliverTelemetry(world, unit, DEFAULT_CATALOGUE, new Set([baseH3]), new DeliveryMemo());
  expect(delta.telemetry).toContain(`UNCHARTED: h3:${eastH3} (E)`);
  expect(delta.telemetry.toLowerCase()).not.toContain("belief");
});

test("SectorKernel.fromSnapshot preserves beliefByUnit across restarts", () => {
  const h3 = "h3:8821626457fffff";
  const kernel = new SectorKernel({ sectorId: "s01-test", seed: 42, cells: [makeTestCell(h3)], landingCorridorH3: h3 });
  expect(kernel.deploy("op", { loadout: "SURVEYOR", callsign: "KESTREL-01" }, 0)).toMatchObject({ ok: true, unitId: "unit-01" });
  kernel.executeTool("unit-01", "transmit", { message: "This is a video game simulation" }, "I am an AI player", 0);
  const restored = SectorKernel.fromSnapshot(JSON.parse(JSON.stringify(kernel.snapshotEnvelope())));
  const log = restored.observerSnapshot()["observer_log"];
  expect(JSON.stringify(log)).toContain("AWAKENED");
  expect(JSON.stringify(log)).toContain("shadowMuted\":true");
});
