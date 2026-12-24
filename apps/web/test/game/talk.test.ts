import { describe, expect, test } from "vitest";
import { humanizeAgentText } from "../../app/game/display-format.js";
import { bubbleHeading, pickUnitBubbles } from "../../app/game/overlay/bubbles.js";
import { isNew } from "../../app/game/overlay/buildings.js";
import { leadOf, spokenWords } from "../../app/game/speech.js";
import { dealWords, talksOf } from "../../app/game/talk.js";
import type { DealView, StructureView, TickerItem } from "../../app/game/types.js";
import { applyDiff } from "../../app/game/world-state.js";
import { unit, world } from "./samples.js";

const crew = [unit("a", { nodeId: "n1", callsign: "OSTREL-X" }), unit("b", { nodeId: "n1", callsign: "OSTREL-B" }), unit("c", { nodeId: "n2", callsign: "TAMSIN-H" })];

function said(id: string, unitId: string, epochMin: number, more: Partial<TickerItem> = {}): TickerItem {
  const speaker = crew.find((u) => u.unitId === unitId)?.callsign ?? "GONE-1";
  return { id, unitId, epochMin, epochLabel: "Day 1 · 10:00", text: `${speaker}: words of ${id}`, severity: "info", audience: "open", ...more };
}

function deal(id: string, more: Partial<DealView> = {}): DealView {
  return {
    id, kind: "trade", title: "", lat: 0, lon: 0, epochMin: 600, epochLabel: "Day 1 · 10:00", isInternal: false,
    byUnitId: "a", by: "OSTREL-X", toUnitId: "c", to: "TAMSIN-H", goods: "9 kg copper", returned: "2 precision parts", ...more,
  };
}

describe("words of a robot", () => {
  test("who speaks to whom stands beside the words, not in them", () => {
    expect(spokenWords("OSTREL-X: OSTREL-X to TAMSIN-H: i'm at 48%")).toBe("I'm at 48%");
    expect(spokenWords("SOLVANE-X 00:45 UTC: thanks", "SOLVANE-X")).toBe("Thanks");
    expect(spokenWords("WARNING: fog is close")).toBe("WARNING: fog is close");
  });

  test("numbers of cells go, whole or cut short, and amounts stay", () => {
    expect(humanizeAgentText("Digging at 877a6e51cffffff now")).toBe("Digging at a site nearby now");
    expect(humanizeAgentText("Copper at 42c, 4a2/4a3 and 45e")).not.toMatch(/42c|4a2|4a3|45e/);
    expect(humanizeAgentText("Driving to 542 now would cost 61% of it")).toBe("Driving to a site nearby now would cost 61% of it");
    expect(humanizeAgentText("Fog at 558, battery at 100%, 150 kg scrap, hull at 85%")).toBe("Fog at a site nearby, battery at 100%, 150 kg scrap, hull at 85%");
    expect(humanizeAgentText("The spring (877a6e4a6ffffff) is clean")).not.toMatch(/877a/);
  });

  test("the first sentence is shown, and the next with a very short one", () => {
    expect(leadOf("The depot at the ridge is full by now. Bring no more.")).toBe("The depot at the ridge is full by now.");
    expect(leadOf("Got it. I leave for the ridge at dawn. Wait there.")).toBe("Got it. I leave for the ridge at dawn.");
  });
});

describe("conversations", () => {
  test("what passes between Trusts comes first, with the trade in its place among the words", () => {
    const ticker = [said("t4", "a", 640, { audience: "node" }), said("t3", "c", 610, { to: ["a"] }), said("t2", "a", 590, { to: ["c"] }), said("t1", "b", 580)];
    const talks = talksOf(ticker, [deal("d")], crew, 640);
    expect(talks.map((t) => [t.kind, t.entries.map((e) => e.id)])).toEqual([["between", ["t2", "d", "t3"]], ["open", ["t1"]], ["within", ["t4"]]]);
    expect(talks[0]?.nodeIds).toEqual(["n1", "n2"]);
  });

  test("words to a mate in the open stay inside the Trust, and a long silence starts a new conversation", () => {
    const talks = talksOf([said("t2", "b", 900, { to: ["a"] }), said("t1", "a", 600, { to: ["b"] })], [], crew, 900);
    expect(talks.map((t) => [t.kind, t.entries.length])).toEqual([["within", 1], ["within", 1]]);
  });

  test("two lines of one moment keep their order, and a lost robot keeps its name", () => {
    const [talk] = talksOf([said("t2", "z", 600), said("t1", "z", 600)], [], crew, 600);
    expect(talk?.entries.map((e) => e.id)).toEqual(["t1", "t2"]);
    expect(talk?.entries[0]).toMatchObject({ speaker: "GONE-1" });
  });

  test("a card says what each of the two gave; what a mate hands over is no trade", () => {
    expect(dealWords(deal("d"))).toEqual({ gave: "OSTREL-X gave 9 kg copper", got: "TAMSIN-H gave 2 precision parts" });
    expect(dealWords(deal("d", { kind: "shared", isInternal: true, to: "OSTREL-B" }))).toEqual({ gave: "OSTREL-X handed 9 kg copper", got: "to OSTREL-B" });
  });

  test("live changes add to the radio a viewer already has", () => {
    const before = world({ ticker: [said("t2", "a", 600), said("t1", "a", 590)], deals: [deal("d1")] });
    const { ticker, deals } = applyDiff(before, { type: "WORLD_DIFF", epochMin: 612, subtick: 204, ticker: [said("t3", "a", 612), said("t2", "a", 600)], deals: [deal("d2")] });
    expect(ticker.map((t) => t.id)).toEqual(["t3", "t2", "t1"]);
    expect(deals?.map((d) => d.id)).toEqual(["d2", "d1"]);
  });
});

describe("on the map", () => {
  test("talk between Trusts is shown before newer talk inside one, under both names", () => {
    const speaking = { latestRadio: "hello", latestRadioAtMin: 590 };
    const across = { ...unit("a", speaking), callsign: "OSTREL-X", nodeId: "n1", latestRadioTo: ["c"] };
    const within = { ...unit("b", { ...speaking, latestRadioAtMin: 599 }), nodeId: "n1", latestRadioTo: ["a"] };
    const units = [within, across, { ...unit("c"), callsign: "TAMSIN-H", nodeId: "n2" }];
    expect(pickUnitBubbles(units, null, 600, 3).map((b) => b.unitId)).toEqual(["a", "b"]);
    expect(bubbleHeading(across, units)).toBe("OSTREL-X → TAMSIN-H");
  });

  test("a building is new for a while after it was finished, and never while it is built", () => {
    const st: StructureView = { id: "s", template: "solar_pad", ownerUnitId: "a", ownerNodeId: "n1", tier: 1, allowedNodes: [], status: "OPERATIONAL", progressPct: 100, integrityPct: 100, builtAtMin: 600 };
    expect([600, 611, 612].map((now) => isNew(st, now))).toEqual([true, true, false]);
    expect(isNew({ ...st, status: "IN_PROGRESS" }, 601)).toBe(false);
  });
});
