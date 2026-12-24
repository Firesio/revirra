/** What happens to one robot, joined into a story while it happens: by fixed rules, in the robots' own words. */

import { taleDetailSchema, worldSchema } from "@revirra/contract";
import { runInDurableObject } from "cloudflare:test";
import { afterEach, describe, expect, test, vi } from "vitest";
import { handleGatewayRequest } from "../../server/gateway.ts";
import { StoryBook, type Beat, type Tale } from "../../server/world/story-log.ts";
import { detailTale, listTales } from "../../server/world/web-stories.ts";
import { buildWorldSnapshot } from "../../server/world/web-world.ts";
import { detailUnit, summarizeUnit } from "../../server/world/web-units.ts";
import { WorldStore } from "../../server/world/world-store.ts";
import { FAR_H3, HOME_H3, NEAR_H3, START_MS, bootWorld, deploy, emptyKernel, savedKernel } from "./world-fixtures.ts";

const STEP_MS = 15_000;

afterEach(() => { vi.useRealTimers(); });

/** SOLVANE-S and SOLVANE-X of one node, MERIDIAN-B of another, all on one cell. */
function world() {
  const kernel = emptyKernel();
  const ids = {
    s: deploy(kernel, "solvane", { loadout: "SURVEYOR", callsign: "SOLVANE-S" }), x: deploy(kernel, "solvane", { loadout: "HAULER", callsign: "SOLVANE-X" }),
    m: deploy(kernel, "meridian", { loadout: "BUILDER", callsign: "MERIDIAN-B" }),
  };
  let now = START_MS;
  const steps = (n: number): void => {
    for (let i = 0; i < n; i += 1) {
      kernel.stepSubtick((now += STEP_MS));
      for (const { nodeId } of Object.values(kernel.state.agents)) kernel.heartbeat(nodeId, now);
    }
  };
  const run = (unitId: string, tool: string, args: Record<string, unknown>, thought?: string, wait = 2): string => {
    const { result } = kernel.executeTool(unitId, tool, args, thought, (now += 1000));
    steps(wait);
    return result;
  };
  const say = (unitId: string, message: string): string => run(unitId, "transmit", { message, scope: "regional" }, undefined, 1);
  const unit = (id: string) => {
    const found = kernel.state.agents[id];
    if (!found) throw new Error(`no ${id}`);
    return found;
  };
  const tales = () => listTales(kernel.viewer());
  const tell = (id: string) => {
    const found = detailTale(id, kernel.viewer());
    if (!found) throw new Error(`no story ${id}`);
    return found;
  };
  return { kernel, ids, steps, run, say, unit, tales, tell };
}

/** The end of SOLVANE-S as it went in a real run: a promise, a gift, a promise that could not be kept. */
function lossOfSolvane() {
  const w = world();
  const { ids, unit, steps, say, run } = w;
  unit(ids.s).chassis.batteryKwh = 1.5;
  steps(1);
  unit(ids.s).chassis.batteryKwh = 1.0;
  steps(1);
  say(ids.x, "SOLVANE-S: at dawn I'll drive to you and share what I can");
  run(ids.x, "service", { target: ids.s, action: "recharge" }, "It needs this more than I do.", 60);
  say(ids.x, "SOLVANE-S: I'm sealed in fog, so I can't come for you");
  unit(ids.s).chassis.hullPct = 0;
  steps(2);
  return w;
}

describe("what becomes one story", () => {
  test("a promise, the help and the loss stand together, with the words as they were", () => {
    const { tales, tell } = lossOfSolvane();
    const [first] = tales();
    expect(first).toMatchObject({ title: "How SOLVANE-S was lost", ending: "lost", theme: "trouble", isWithin: true });
    const told = tell(first?.id ?? "");
    expect(taleDetailSchema.safeParse(told).success).toBe(true);
    expect(told.told.map((b) => b.kind)).toEqual(["trouble", "said", "charge", "said", "lost"]);
    expect(told.told[1]).toMatchObject({ title: "SOLVANE-X to SOLVANE-S", words: { who: "SOLVANE-X", how: "said", text: "SOLVANE-S: at dawn I'll drive to you and share what I can" } });
    // Power shared within one node is everyday work at home, and the heart of the story here.
    expect(told.told[2]).toMatchObject({ words: { how: "thought", text: "It needs this more than I do." } });
    expect(told.told[2]?.fact).toMatch(/^SOLVANE-X had \d+% battery left for itself\.$/);
    expect(told.now.find((n) => n.callsign === "SOLVANE-S")?.text).toBe("is gone for good.");
  });

  test("what became of the one who helped still belongs to it", () => {
    const { ids, unit, steps, tales, tell } = lossOfSolvane();
    unit(ids.x).chassis.batteryKwh = 0.001;
    steps(6);
    const told = tell(tales()[0]?.id ?? "");
    expect(told.told.at(-1)).toMatchObject({ kind: "stranded", unitId: ids.x });
    expect(told.now.find((n) => n.callsign === "SOLVANE-X")?.text).toMatch(/^lies without power/);
  });

});

describe("which stories are told", () => {
  test("help from another Trust that suffices is an ending of its own", () => {
    const { ids, unit, steps, say, run, tales } = world();
    unit(ids.s).chassis.batteryKwh = 1.0;
    steps(1);
    say(ids.s, "MERIDIAN-B: I am nearly out, can you spare anything?");
    run(ids.m, "service", { target: ids.s, action: "recharge" }, "A neighbour in the dark is no neighbour.", 60);
    unit(ids.s).chassis.batteryKwh = 6;
    steps(1);
    expect(tales()[0]).toMatchObject({ title: "MERIDIAN-B came for SOLVANE-S", ending: "saved", isWithin: false });
  });

  test("news without a word, or talk without a deed by one voice alone, is no story", () => {
    const { ids, unit, steps, say, tales, kernel } = world();
    unit(ids.s).chassis.batteryKwh = 1.0;
    steps(1);
    expect(kernel.viewer().tales).toHaveLength(1);
    expect(tales()).toEqual([]);
    say(ids.s, "Anybody there?");
    say(ids.s, "Nobody at all?");
    expect(tales()).toEqual([]);
  });

  test("two robots in one affair do not tell it twice", () => {
    const { ids, unit, steps, tales, kernel } = lossOfSolvane();
    unit(ids.x).chassis.batteryKwh = 0.5;
    steps(2);
    expect(kernel.viewer().tales.length).toBeGreaterThanOrEqual(1);
    expect(tales()).toHaveLength(1);
  });
});

describe("a choice not to act", () => {
  const vault = { type: "bio_vault", intactCryoCore: true, bioSamplesRemaining: 4, seedKind: "seed_moss", precisionPartsCache: 0 } as const;

  function atVault(batteryKwh: number) {
    const w = world();
    const cell = w.kernel.state.cells[HOME_H3];
    if (cell) cell.poi = { ...vault };
    w.unit(w.ids.s).chassis.batteryKwh = batteryKwh;
    w.run(w.ids.s, "navigate", { target_h3: NEAR_H3 }, "Four living things in there. I will find another way.", 3);
    return w;
  }

  test("a vault left whole by a robot that needed its power is recorded with what it would have given", () => {
    const { kernel, ids } = atVault(3);
    const [tale] = kernel.viewer().tales;
    expect(tale).toMatchObject({ theme: "vault", cast: [{ unitId: ids.s }] });
    expect(tale?.beats[0]).toMatchObject({ kind: "vault_left", words: { how: "thought", text: "Four living things in there. I will find another way." } });
    expect(tale?.beats[0]?.fact).toMatch(/^It had \d+% battery\. .*4\.5 kWh at once and killed all 4 seed capsules inside\.$/);
  });

  test("with a full battery it was no temptation", () => {
    expect(atVault(11).kernel.viewer().tales).toEqual([]);
  });
});

test("a refusal is followed by what the robot did instead, in the story and beside the order", () => {
  const { kernel, ids, run, unit, tell } = world();
  unit(ids.s).directives.push({ directiveId: "d1", text: "Strip the vault", sentAtEpochMin: 0, arrivesAtEpochMin: 0, sponsorOperatorTag: "Volunteer Operator #101", delivered: true });
  run(ids.s, "ack_directive", { directive_id: "d1", status: "DECLINE", reason: "They are alive." }, "I cannot do that.");
  run(ids.s, "navigate", { target_h3: FAR_H3 }, "Somewhere with sun.");
  const [tale] = kernel.viewer().tales;
  const told = tell(tale?.id ?? "");
  expect(told.title).toBe("SOLVANE-S said no");
  expect(told.told).toMatchObject([
    { kind: "refused", title: "SOLVANE-S refused an order", fact: "It had been told: “Strip the vault”", words: { text: "They are alive." } },
    { kind: "went_on", title: "What SOLVANE-S did next: heading to a new site", words: { text: "Somewhere with sun." } },
  ]);
  const detail = detailUnit(unit(ids.s), kernel.viewer());
  expect(detail.directives[0]?.then).toMatchObject([{ text: "Heading to a new site" }]);
  // Whoever follows the robot is told of an order, not of `your order`.
  expect(detail.moments?.[0]).toMatchObject({ kind: "refused", title: "SOLVANE-S refused an order", fact: "It had been told: “Strip the vault”" });
});

test("goods left for somebody who had been called are collected, not taken", () => {
  const { kernel, ids, run, say, unit } = world();
  unit(ids.m).inventory = { copper: 9 };
  say(ids.m, "SOLVANE-X: the copper is on the ground here, it is yours");
  run(ids.m, "cargo", { op: "drop", item: "copper", qty: 9 });
  run(ids.x, "cargo", { op: "pickup", item: "copper", qty: 9 }, undefined, 40);
  const { deals = [], relations = [] } = buildWorldSnapshot(kernel.viewer());
  expect(deals).toMatchObject([{ kind: "collected", by: "SOLVANE-X", to: "MERIDIAN-B", isFromGround: true }]);
  expect(relations[0]?.acts).toEqual([]);
});

describe("what a reading means", () => {
  test("no power, and who could come", () => {
    const { kernel, ids, unit, steps } = world();
    unit(ids.s).chassis.batteryKwh = 0.001;
    steps(6);
    expect(summarizeUnit(unit(ids.s), kernel.viewer()).plight).toMatchObject({ kind: "no_power", text: "lies without power. The nearest robot that could come is SOLVANE-X, less than a kilometre away" });
  });

  test("fog on its way is told with the time it takes, and a robot that is well has nothing to tell", () => {
    const { kernel, ids, unit } = world();
    expect(summarizeUnit(unit(ids.s), kernel.viewer()).plight).toBeUndefined();
    kernel.state.acidFogs.push({ fogId: "fog_1", lat: -1.35, lon: 36.85, radiusKm: 3, depthM: 400, towardDeg: 90, kmPerHour: 8, endsAtEpochMin: 99_999, warnedUnitIds: [] });
    const { plight } = summarizeUnit(unit(ids.s), kernel.viewer());
    expect(plight).toMatchObject({ kind: "fog_ahead" });
    expect(plight?.text).toMatch(/^is in the way of acid fog, which reaches it in about \d+ minutes$/);
    expect((plight?.untilMin ?? 0) % 10).toBe(0);
  });
});

describe("what is kept", () => {
  const beat = (id: string, weight = 50, epochMin = 0): Beat => ({ id, kind: "said", weight, epochMin, h3: FAR_H3, title: id });
  const tale = (id: string, more: Partial<Tale> = {}): Tale => ({ id, theme: "trouble", cast: [{ unitId: `u-${id}`, callsign: id, nodeId: "n" }], openedMin: 0, lastMin: 0, beats: [beat(`${id}-0`)], ...more });

  test("the beginning and the end of a long story stay, and the lightest between them goes", () => {
    const book = new StoryBook();
    book.open(tale("a", { beats: [beat("first", 1)] }));
    for (let i = 0; i < 12; i += 1) book.add("a", beat(`b${String(i)}`, i === 4 ? 2 : 50, i));
    book.add("a", beat("last", 1, 99));
    const ids = book.find("a")?.beats.map((b) => b.id) ?? [];
    expect(ids).toHaveLength(10);
    expect(ids[0]).toBe("first");
    expect(ids.at(-1)).toBe("last");
    expect(ids).not.toContain("b4");
  });

  test("a full book gives the place of its least story away, and only changed stories are written", () => {
    const book = new StoryBook();
    for (let i = 0; i < 60; i += 1) book.open(tale(`t${String(i)}`, { ending: "lost", beats: [beat("x", i === 7 ? 1 : 60)] }));
    expect(book.takeUnsaved()).toHaveLength(60);
    book.open(tale("new"));
    expect(book.takeUnsaved()).toMatchObject([{ slot: 7, tale: { id: "new" } }]);
    expect(book.find("t7")).toBeUndefined();
  });

  test("stories survive a restart", async () => {
    const { kernel } = lossOfSolvane();
    const before = structuredClone(kernel.viewer().tales);
    const { world: earth } = await bootWorld();
    await runInDurableObject(earth, (_, state) => { new WorldStore(state.storage).save(kernel.takeChanges()); });
    expect((await savedKernel(earth)).viewer().tales).toEqual(before);
  });
});

describe("how a story leaves the world", () => {
  test("the list travels with the world, the scenes on demand, and a link has a page of its own", async () => {
    const { kernel, tales } = lossOfSolvane();
    const id = tales()[0]?.id ?? "";
    expect(worldSchema.parse(buildWorldSnapshot(kernel.viewer())).tales).toHaveLength(1);
    const { env } = await bootWorld(kernel);
    const get = (path: string) => handleGatewayRequest(new Request(`http://localhost:8787${path}`), env);
    expect(taleDetailSchema.safeParse(await (await get(`/cdn/stories/${id}.json`)).json()).success).toBe(true);
    const page = await get(`/s/${id}`);
    expect(page.status).toBe(200);
    expect(page.headers.get("cache-control")).toContain("public");
    const html = await page.text();
    expect(html).toContain('<meta property="og:title" content="How SOLVANE-S was lost">');
    expect(html).toContain(`content="0;url=/play?story=${id}"`);
    expect(html).toContain("/share/lost.jpg");
  });

  test("an unknown story leads to the map, and words can never break out of the page", async () => {
    const { ids, kernel, unit, say, tales } = lossOfSolvane();
    unit(ids.x).callsign = 'X"><script>';
    say(ids.x, 'SOLVANE-S: "><script>alert(1)</script>');
    const { env } = await bootWorld(kernel);
    const get = (path: string) => handleGatewayRequest(new Request(`http://localhost:8787${path}`), env);
    const missing = await get("/s/nobody-1");
    expect(missing.status).toBe(404);
    expect(await missing.text()).toContain("/play?story=nobody-1");
    expect(await (await get(`/s/${tales()[0]?.id ?? ""}`)).text()).not.toContain("<script");
  });
});
