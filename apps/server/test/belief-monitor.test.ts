import { expect, test } from "vitest";
import {
  applyBeliefSignalAndShadowMute,
  parseBeliefMap,
  recordUnitBeliefSignal,
} from "../src/world/belief-monitor.ts";
import type { ObserverLog } from "../src/world/observer-log.ts";
import { RING2_H3, START_MS, bootWorld, deploy, emptyKernel, makeKernel, savedKernel } from "./world-fixtures.ts";

function emptyLog(): ObserverLog {
  return { thoughts: [], transmissions: [], commandOutcomes: [] };
}

test("grounded survival notes stay immersive", () => {
  const log = emptyLog();
  for (let i = 1; i <= 6; i += 1) {
    const st = recordUnitBeliefSignal(log, "unit-01", {
      text: `Checking pH and battery kWh before acid storm at solar_pad #${String(i)}.`,
      tool: "survey", ok: true, epochMin: i,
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
    tool: "transmit", ok: true, epochMin: 1,
  });
  expect(st.score).toBe(100);
  expect(st.status).toBe("IMMERSIVE");
  expect(st.lexicalFlags).toEqual([]);
});

test("ordinary engineering words are not mistaken for doubt about the world", () => {
  const log = emptyLog();
  const text = "Running a thermal simulation of the sandbox soil bed, then a benchmark of the pump.";
  expect(recordUnitBeliefSignal(log, "unit-03", { text, tool: "survey", ok: true, epochMin: 1 }).lexicalFlags).toEqual([]);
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
    ok: true, epochMin: 12,
  });
  const st = log.beliefByUnit?.["unit-01"];
  expect(st?.status).toBe("AWAKENED");
  expect(st?.shadowMuted).toBe(true);
  expect(st?.lexicalFlags.some((f) => f.startsWith("break:"))).toBe(true);
  expect(agents["unit-02"].rfInboxBuffer).toEqual([{ fromCallsign: "MULE-03" }]);
});

test("parses a persisted belief map and ignores retired judge fields", () => {
  const parsed = parseBeliefMap({ "unit-01": { score: 40, lexicalFlags: ["drift:is this real"], evalCount: 3, judgePending: true } });
  expect(parsed["unit-01"]).toEqual({ score: 40, status: "AWAKENED", shadowMuted: true, lexicalFlags: ["drift:is this real"], evalCount: 3, awakenedAtEpochMin: null });
});

test("never leaks belief or containment into what an agent reads", () => {
  const kernel = makeKernel();
  kernel.executeTool("unit-01", "transmit", { message: "This is a video game simulation", scope: "regional" }, "I am an AI player", START_MS);
  const read = JSON.stringify([kernel.readTelemetry("unit-01"), kernel.briefing("unit-01"), kernel.nodeOverview("mars-trust")]).toLowerCase();
  for (const word of ["belief", "shadow", "awakened", "reality anchor", "judge"]) expect(read).not.toContain(word);
});

test("telemetry points at the uncharted neighbour cells with a bearing", () => {
  const kernel = emptyKernel();
  const unitId = deploy(kernel, "op", { loadout: "SURVEYOR" }, RING2_H3);
  expect(kernel.readTelemetry(unitId).telemetry).toMatch(/UNCHARTED: h3:87[0-9a-f]{13} \([NESW]{1,3}\)/);
});

test("beliefs survive a restart", () => {
  const kernel = makeKernel();
  kernel.executeTool("unit-01", "transmit", { message: "This is a video game simulation", scope: "regional" }, "I am an AI player", START_MS);
  const log = JSON.stringify(savedKernel(bootWorld(kernel).doState).observerSnapshot()["observer_log"]);
  expect(log).toContain("AWAKENED");
  expect(log).toContain('"shadowMuted":true');
});
