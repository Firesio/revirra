/** What an owner finds on coming back: chosen by fixed rules, in the robots' own words, for the owner alone. */

import { homeSchema } from "@revirra/contract";
import { runInDurableObject } from "cloudflare:test";
import { afterEach, expect, test, vi } from "vitest";
import { NodeHomes, type HomeMoment } from "../../server/world/home-log.ts";
import { pickMoments, projectHome } from "../../server/world/web-home.ts";
import { WorldKernel } from "../../server/world/world-kernel.ts";
import { WorldStore } from "../../server/world/world-store.ts";
import { FAR_H3, START_MS, bootWorld, deploy, makeKernel, savedKernel } from "./world-fixtures.ts";

const STEP_MS = 15_000;

afterEach(() => { vi.useRealTimers(); });

function world() {
  const kernel = makeKernel();
  let now = START_MS;
  const steps = (n: number): void => {
    for (let i = 0; i < n; i += 1) {
      kernel.stepSubtick((now += STEP_MS));
      for (const { nodeId } of Object.values(kernel.state.agents)) kernel.heartbeat(nodeId, now);
    }
  };
  const run = (unitId: string, tool: string, args: Record<string, unknown>, thought?: string, wait = 40): string => {
    const { result } = kernel.executeTool(unitId, tool, args, thought, (now += 1000));
    steps(wait);
    return result;
  };
  const unit = (id: string) => {
    const found = kernel.state.agents[id];
    if (!found) throw new Error(`no ${id}`);
    return found;
  };
  const home = (id: string, since?: number) => projectHome(kernel.state, unit(id).nodeId, kernel.homeOf(unit(id).nodeId), since);
  return { kernel, steps, run, unit, home };
}

const moment = (id: string, more: Partial<HomeMoment> = {}): HomeMoment => ({ id, kind: "built", weight: 50, epochMin: 0, h3: FAR_H3, title: id, ...more });

test("both sides of a gift find it at home, with the thought behind it as it was", () => {
  const { run, unit, home } = world();
  unit("unit-01").inventory = { precision_parts: 1 };
  run("unit-01", "give", { target: "OSPREY-02", item: "precision_parts", qty: 1 }, "They need it more than I do.");
  for (const id of ["unit-01", "unit-02"]) {
    const view = home(id);
    expect(view.moments).toMatchObject([{ kind: "gift", title: "KESTREL-01 gave 1 precision parts to OSPREY-02", words: { who: "KESTREL-01", how: "thought", text: "They need it more than I do." } }]);
    // On top stands one of the owner's own; what a stranger thought stays in the story.
    expect(view.headline?.who).toBe(id === "unit-01" ? "KESTREL-01" : undefined);
    expect(homeSchema.safeParse(view).success).toBe(true);
  }
});

test("a way to somebody without power that is given up is told with what had been promised and why it ended", () => {
  const { kernel, run, steps, unit, home } = world();
  const sent = run("unit-01", "transmit", { message: "OSPREY-02: I will come and charge you", scope: "regional" }, undefined, 1);
  expect(sent).toContain("of other nodes");
  unit("unit-02").h3Index = FAR_H3;
  unit("unit-02").chassis.batteryKwh = 0.001;
  steps(6);
  expect(unit("unit-02").lifecycleState).toBe("SHUTDOWN");
  expect(run("unit-01", "navigate", { target_h3: FAR_H3 }, "Off to help.", 2)).toContain("CMD_ACCEPTED");
  run("unit-01", "abort", { task_id: "all" }, "Too far for my battery.", 1);
  const told = home("unit-01").moments.find((m) => m.kind === "turned_back");
  expect(told).toMatchObject({ before: { how: "said", text: "OSPREY-02: I will come and charge you" }, words: { how: "thought", text: "Too far for my battery." } });
  expect(told?.title).toMatch(/^KESTREL-01 broke off its way to OSPREY-02 after \d+ minutes?$/);
  expect(told?.fact).toContain("OSPREY-02 lay there without power.");
  // Back on the same way: it had only halted.
  run("unit-01", "navigate", { target_h3: FAR_H3 }, undefined, 2);
  expect(kernel.homeOf(unit("unit-01").nodeId).moments.some((m) => m.kind === "turned_back")).toBe(false);
});

test("arriving is no way given up, and nor is a short change of route", () => {
  const { kernel, run, unit } = world();
  run("unit-02", "navigate", { target_h3: FAR_H3 }, undefined, 2);
  run("unit-02", "abort", { task_id: "all" }, undefined, 1);
  run("unit-01", "navigate", { target_h3: FAR_H3 }, undefined, 120);
  expect(unit("unit-01").h3Index).toBe(FAR_H3);
  for (const id of ["unit-01", "unit-02"]) expect(kernel.homeOf(unit(id).nodeId).moments.filter((m) => m.kind === "turned_back")).toEqual([]);
});

test("only what came after the last visit counts as news", () => {
  const { kernel, run, unit, home } = world();
  unit("unit-01").inventory = { copper: 4 };
  run("unit-01", "give", { target: "OSPREY-02", item: "copper", qty: 4 });
  expect(home("unit-01").moments).toHaveLength(1);
  const view = home("unit-01", kernel.state.clock.epochMin);
  expect(view).toMatchObject({ moments: [], moreMoments: 0 });
  expect(view.headline).toBeUndefined();
});

test("an order shows how far it got, and the mission it came down with stands beside it", () => {
  const { kernel, unit } = world();
  const id = deploy(kernel, "mars-trust", { loadout: "HAULER", callsign: "KESTREL-03", safety_rule: "", mission: "Never need anybody" });
  unit(id).directives.push({ directiveId: "d1", text: "Come home", sentAtEpochMin: 0, arrivesAtEpochMin: 9999, sponsorOperatorTag: "Volunteer Operator #101", delivered: true });
  unit("unit-01").directives.push({ directiveId: "d2", text: "Come home", sentAtEpochMin: 0, arrivesAtEpochMin: 0, sponsorOperatorTag: "Volunteer Operator #101", delivered: true, acknowledged: { status: "DECLINE", reason: "Too far", epochMin: 0 } });
  const { nodeId } = unit(id);
  const told = () => projectHome(kernel.state, nodeId, kernel.homeOf(nodeId), undefined).told;
  expect(told()).toMatchObject([{ text: "Come home", to: [{ callsign: "KESTREL-01", status: "DECLINE", reason: "Too far" }, { callsign: "KESTREL-03", status: "ON_ITS_WAY" }] }, { text: "Never need anybody", to: [{ callsign: "KESTREL-03" }] }]);
  // The robot that was given no mission of its own is not said to have one.
  expect(told()).toHaveLength(2);
});

test("three times the same is one piece of news", () => {
  const picked = pickMoments([moment("a"), moment("b"), moment("c"), moment("d", { kind: "talked", weight: 40 }), moment("e", { kind: "gift", weight: 85 })]);
  expect(picked.map((m) => m.id)).toEqual(["e", "a", "d"]);
});

test("a home remembers a few dozen moments and lets the lightest go", () => {
  const homes = new NodeHomes();
  homes.add("n", moment("heavy", { weight: 95 }));
  for (let i = 0; i < 60; i += 1) homes.add("n", moment(`m${String(i)}`, { epochMin: i }));
  const kept = homes.of("n").moments.map((m) => m.id);
  expect(kept).toHaveLength(40);
  expect(kept).toContain("heavy");
  expect(kept).not.toContain("m0");
  expect(homes.takeUnsaved().map((h) => h.nodeId)).toEqual(["n"]);
  expect(homes.takeUnsaved()).toEqual([]);
});

test("a home survives a restart, and a world saved before it was kept opens with an empty one", async () => {
  const { kernel, run, unit } = world();
  unit("unit-01").inventory = { copper: 4 };
  run("unit-01", "give", { target: "OSPREY-02", item: "copper", qty: 4 }, "A gift.");
  const { nodeId } = unit("unit-01");
  const before = structuredClone(kernel.homeOf(nodeId));
  const { kernelState, observerLog, devPacingMode } = kernel.takeChanges();
  expect(WorldKernel.restore({ kernelState, observerLog, devPacingMode }, [], () => "").homeOf(nodeId)).toEqual({ moments: [], built: {} });
  kernel.homeOf(nodeId);
  const { world: earth } = await bootWorld();
  await runInDurableObject(earth, (_, state) => {
    new WorldStore(state.storage).save({ ...kernel.takeChanges(), homeLogs: [{ nodeId, log: before }] });
  });
  expect((await savedKernel(earth)).homeOf(nodeId)).toEqual(before);
});

test("a home is given to its own sponsor", async () => {
  const { kernel, run, unit } = world();
  unit("unit-01").inventory = { copper: 4 };
  run("unit-01", "give", { target: "OSPREY-02", item: "copper", qty: 4 }, "A gift.");
  const { world: earth } = await bootWorld(kernel);
  expect((await earth.sponsorHome("mars-trust", undefined)).moments).toHaveLength(1);
  expect(await earth.sponsorHome("nobody", undefined)).toMatchObject({ moments: [], buildings: [], told: [], open: [] });
});
