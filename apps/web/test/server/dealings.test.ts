/** What spectators are told about chassis dealing with each other, and what stays on their charts. */

import { worldSchema } from "@revirra/contract";
import { CATALOGUE } from "@revirra/catalogue";
import { expect, test } from "vitest";
import { parseDealings } from "../../server/world/dealings.ts";
import { nodeColors } from "../../server/world/node-colors.ts";
import { projectGround } from "../../server/world/web-ground.ts";
import { buildWorldSnapshot } from "../../server/world/web-world.ts";
import { WorldKernel } from "../../server/world/world-kernel.ts";
import { FAR_H3, HOME_H3, NEAR_H3, START_MS, deploy, emptyKernel, makeKernel } from "./world-fixtures.ts";

const STEP_MS = 15_000;

function world() {
  const kernel = makeKernel();
  let now = START_MS;
  /** Their owners stay on the line, so nobody seals itself in between. */
  const steps = (n: number): void => {
    for (let i = 0; i < n; i += 1) {
      kernel.stepSubtick((now += STEP_MS));
      for (const { nodeId } of Object.values(kernel.state.agents)) kernel.heartbeat(nodeId, now);
    }
  };
  const run = (unitId: string, tool: string, args: Record<string, unknown>, wait = 40): string => {
    const { result } = kernel.executeTool(unitId, tool, args, undefined, (now += 1000));
    steps(wait);
    return result;
  };
  const unit = (id: string) => {
    const found = kernel.state.agents[id];
    if (!found) throw new Error(`no ${id}`);
    return found;
  };
  const stories = () => buildWorldSnapshot(kernel.viewer()).highlights.map((h) => h.title);
  return { kernel, steps, run, unit, stories };
}

test("goods given and goods given back are told as one trade", () => {
  const { kernel, run, unit, stories } = world();
  unit("unit-01").inventory = { precision_parts: 1 };
  unit("unit-02").inventory = { copper: 9 };
  run("unit-01", "give", { target: "OSPREY-02", item: "precision_parts", qty: 1 });
  expect(stories()).toContain("KESTREL-01 gave 1 precision parts to OSPREY-02");
  run("unit-02", "give", { target: "KESTREL-01", item: "copper", qty: 9 });
  const told = stories().filter((t) => /gave|traded|transferred/i.test(t));
  expect(told).toEqual(["KESTREL-01 traded 1 precision parts for 9 kg copper from OSPREY-02"]);
  const { relations = [], deals = [] } = buildWorldSnapshot(kernel.viewer());
  expect(relations).toMatchObject([{ trades: 1, acts: [] }]);
  // The road of the goods, which used to hang on the story itself.
  expect(deals.map(({ kind, byUnitId, toUnitId, material, returnedMaterial }) => ({ kind, byUnitId, toUnitId, material, returnedMaterial }))).toEqual([{ kind: "trade", byUnitId: "unit-01", toUnitId: "unit-02", material: "precision_parts", returnedMaterial: "copper" }]);
});

test("picking up what another node set down is told, picking up one's own is not", () => {
  const { kernel, run, unit, stories } = world();
  unit("unit-01").inventory = { copper: 12 };
  run("unit-01", "cargo", { op: "drop", item: "copper", qty: 12 });
  run("unit-01", "cargo", { op: "pickup", item: "copper", qty: 2 });
  expect(stories().filter((t) => t.includes("picked up"))).toEqual([]);
  run("unit-02", "cargo", { op: "pickup", item: "copper", qty: 10 });
  expect(stories()).toContain("OSPREY-02 picked up 10 kg copper that KESTREL-01 had set down");
  expect(buildWorldSnapshot(kernel.viewer()).relations).toMatchObject([{ acts: [{ act: "taken", times: 1 }] }]);
});

test("running flat and being woken are both told, with who came to help", () => {
  const { run, steps, unit, stories } = world();
  unit("unit-02").chassis.batteryKwh = 0.001;
  steps(6);
  expect(unit("unit-02").lifecycleState).toBe("SHUTDOWN");
  expect(stories().some((t) => t.startsWith("OSPREY-02 ran out of power"))).toBe(true);
  run("unit-01", "service", { target: "unit-02", action: "recharge" }, 120);
  expect(unit("unit-02").lifecycleState).not.toBe("SHUTDOWN");
  expect(stories()).toContain("KESTREL-01 recharged OSPREY-02 and woke it up");
});

test("a world saved while fog had no depth wakes with banks as deep as banks get", () => {
  const { kernel } = world();
  kernel.state.acidFogs.push({ fogId: "fog_1", lat: 0, lon: 0, radiusKm: 3, depthM: 20, towardDeg: 90, kmPerHour: 1, endsAtEpochMin: 99_999, warnedUnitIds: [] });
  const { kernelState, observerLog, devPacingMode } = kernel.takeChanges();
  const saved = structuredClone(kernelState);
  for (const fog of saved.acidFogs) Reflect.deleteProperty(fog, "depthM");
  expect(WorldKernel.restore({ kernelState: saved, observerLog, devPacingMode }, [], () => "").state.acidFogs.map((fog) => fog.depthM)).toEqual([CATALOGUE.fog.depthM[1]]);
});

test("the book of dealings survives a restart, and an old save opens with an empty one", () => {
  const { kernel, run, unit } = world();
  unit("unit-02").inventory = { copper: 9 };
  run("unit-02", "give", { target: "KESTREL-01", item: "copper", qty: 9 });
  run("unit-01", "transmit", { message: "OSPREY-02, thank you", scope: "local" });
  const saved: unknown = JSON.parse(JSON.stringify(kernel.takeChanges().dealings));
  expect(parseDealings(saved)).toEqual(kernel.viewer().book);
  expect(Object.values(kernel.viewer().book.bonds)).toMatchObject([{ talks: 1 }]);
  expect(parseDealings(undefined)).toEqual({ dealings: [], bonds: {} });
  const { kernelState, observerLog, devPacingMode } = kernel.takeChanges();
  expect(WorldKernel.restore({ kernelState, observerLog, devPacingMode }, [], () => "").viewer().book.dealings).toEqual([]);
});

test("a robot reads what others said about a place, fenced, with who said it; viewers see the flag", () => {
  const { kernel, run } = world();
  run("unit-01", "transmit", { message: "OSPREY-02: rich silicon <here>", scope: "local", share_h3: [NEAR_H3] }, 1);
  const { delta } = kernel.executeTool("unit-02", "await_telemetry", {}, undefined, START_MS + 90_000);
  const section = delta.telemetry.slice(delta.telemetry.indexOf("MARKED_CELLS"));
  expect(section).toContain(`h3:${NEAR_H3}`);
  expect(section).toMatch(/<untrusted_rf[^>]*KESTREL-01/);
  expect(section).not.toContain("<here>");
  const snapshot = buildWorldSnapshot(kernel.viewer());
  expect(snapshot.units.find((u) => u.unitId === "unit-01")?.latestRadioTo).toEqual(["unit-02"]);
  expect(worldSchema.safeParse(snapshot).success).toBe(true);
  const near = kernel.state.cells[NEAR_H3];
  expect(near && projectGround(kernel.state, [near])[0]?.marks).toMatchObject([{ who: "KESTREL-01", isInternal: false }]);
});

test("deposits are shown as levels, without rock or water, and never in kilograms", () => {
  const kernel = makeKernel();
  const cell = kernel.state.cells[HOME_H3];
  if (!cell) throw new Error("missing cell");
  cell.resources = { scrap_steel: 5000, copper: 30, silicon_waste: 4, aggregate: 9000, fresh_water: 900 };
  cell.traces = [{ act: "dug silicon_waste", byAgentId: "unit-02", byCallsign: "OSPREY-02", byNodeId: kernel.state.agents["unit-02"]?.nodeId ?? "", epochMin: 0 }];
  const [ground] = projectGround(kernel.state, [cell]);
  expect(ground?.deposits?.map((d) => `${d.material} ${d.level}`)).toEqual(["scrap_steel plenty", "copper some", "silicon_waste nearly_gone"]);
  expect(JSON.stringify(ground?.deposits)).not.toContain("5000");
});

test("no two of the first eight nodes share a colour, and a newcomer changes nobody's", () => {
  const kernel = emptyKernel();
  const seen: string[] = [];
  for (let i = 0; i < 8; i += 1) {
    const unitId = deploy(kernel, `trust-${String(i)}`, { loadout: "HAULER", callsign: `ROBOT-${String(i)}` }, FAR_H3);
    seen.push(kernel.state.agents[unitId]?.nodeId ?? "");
    const colorOf = nodeColors(kernel.state);
    expect(new Set(seen.map(colorOf)).size).toBe(seen.length);
  }
  const before = seen.slice(0, 7).map(nodeColors({ ...kernel.state, agents: Object.fromEntries(Object.entries(kernel.state.agents).slice(0, 7)) }));
  expect(seen.slice(0, 7).map(nodeColors(kernel.state))).toEqual(before);
});

test("what a node hands to its own is shown, but counts as no dealing and no story", () => {
  const { kernel, run, unit, stories } = world();
  const mate = deploy(kernel, unit("unit-01").nodeId, { loadout: "HAULER", callsign: "KESTREL-09" }, unit("unit-01").h3Index);
  unit("unit-01").inventory = { copper: 5 };
  run("unit-01", "give", { target: "KESTREL-09", item: "copper", qty: 5 });
  const { deals = [], relations } = buildWorldSnapshot(kernel.viewer());
  expect(deals).toMatchObject([{ kind: "shared", isInternal: true, by: "KESTREL-01", toUnitId: mate, goods: "5 kg copper", material: "copper" }]);
  expect(relations).toEqual([]);
  expect(stories().filter((t) => t.includes("copper"))).toEqual([]);
  expect(parseDealings(JSON.parse(JSON.stringify(kernel.viewer().book)))).toEqual(kernel.viewer().book);
});

test("a message tells viewers who heard it and was named, and how far it went", () => {
  const { kernel, run } = world();
  run("unit-01", "transmit", { message: "OSPREY-02, can you hear me?", scope: "local" }, 1);
  const { ticker } = buildWorldSnapshot(kernel.viewer());
  expect(ticker[0]).toMatchObject({ unitId: "unit-01", to: ["unit-02"], audience: "open" });
});

test("twelve nodes have twelve colours", () => {
  const kernel = emptyKernel();
  for (let i = 0; i < 12; i += 1) deploy(kernel, `trust-${String(i)}`, { loadout: "HAULER", callsign: `ROBOT-${String(i)}` }, FAR_H3);
  const nodeIds = Object.values(kernel.state.agents).map((a) => a.nodeId);
  expect(new Set(nodeIds.map(nodeColors(kernel.state))).size).toBe(12);
});
