import { describe, expect, test } from "vitest";
import { hasChanged, kmFromHome, placeBuildings, placeRobots } from "../../app/game/home-scene.js";
import type { HomeBuildingView } from "../../app/game/types.js";
import { awayWords, isBack, nextVisit, parseVisit, realWait, roughSpan } from "../../app/game/visits.js";
import { unit } from "./samples.js";

const MIN = 60_000;
const building = (structureId: string, more: Partial<HomeBuildingView> = {}): HomeBuildingView => ({ structureId, template: "solar_pad", status: "OPERATIONAL", isNew: false, lat: -1.3, lon: 36.9, ...more });

describe("when the owner was last here", () => {
  test("a first visit has no before, and half an hour away makes the next one", () => {
    const first = nextVisit(null, "n1", 600, 0);
    expect(first).toEqual({ nodeId: "n1", seenMin: 600, seenMs: 0 });
    expect(isBack(null, "n1", 0)).toBe(true);
    expect(nextVisit(first, "n1", 960, 30 * MIN)).toEqual({ nodeId: "n1", seenMin: 960, seenMs: 30 * MIN, sinceMin: 600, awayMs: 30 * MIN });
  });

  test("loading the page again keeps what counts as news", () => {
    const back = nextVisit({ nodeId: "n1", seenMin: 600, seenMs: 0 }, "n1", 960, 30 * MIN);
    const again = nextVisit(back, "n1", 1080, 40 * MIN);
    expect(again).toMatchObject({ seenMin: 1080, sinceMin: 600, awayMs: 30 * MIN });
    expect(isBack(back, "n1", 40 * MIN)).toBe(false);
  });

  test("another owner on the same browser starts afresh, and a spoilt note is none", () => {
    const stored = { nodeId: "n1", seenMin: 600, seenMs: 0, sinceMin: 1 };
    expect(nextVisit(stored, "n2", 700, MIN)).toEqual({ nodeId: "n2", seenMin: 700, seenMs: MIN });
    expect(parseVisit(JSON.stringify(stored))).toEqual(stored);
    for (const raw of [null, "", "{", "[]", '{"nodeId":3}']) expect(parseVisit(raw)).toBeNull();
  });

  test("spans are said as people say them", () => {
    expect([0, 1, 45, 120, 170, 290, 2 * 1440, 3405, 5 * 1440 + 700].map(roughSpan)).toEqual(["1 minute", "1 minute", "45 minutes", "2 hours", "almost 3 hours", "almost 5 hours", "2 days", "more than 2 days", "more than 5 days"]);
    expect(realWait(915)).toBe("76 minutes");
    expect(awayWords(290 * MIN, 3480)).toBe("You were away almost 5 hours. Down there it was more than 2 days.");
    expect(awayWords(undefined, undefined)).toBe("What stands out since they landed.");
  });
});

describe("the picture of a home", () => {
  const old = building("old"); const made = building("made", { isNew: true }); const gone = building("gone", { isGone: true });

  test("then and now differ by what was built and what fell, and nothing else moves", () => {
    const then = placeBuildings([old, made, gone], "then").placed; const now = placeBuildings([old, made, gone], "now").placed;
    expect(then.map((p) => p.item.structureId)).toEqual(["old", "gone"]);
    expect(now.map((p) => p.item.structureId)).toEqual(["old", "made"]);
    expect(then[0]).toEqual(now[0]);
    expect(hasChanged([old])).toBe(false);
    expect(hasChanged([old, gone])).toBe(true);
  });

  test("everything stays inside the picture, and what finds no room is counted", () => {
    const many = [...Array.from({ length: 7 }, (_, i) => building(`pod${String(i)}`, { template: "pod_shell" })), ...Array.from({ length: 5 }, (_, i) => building(`pad${String(i)}`))];
    const { placed, more } = placeBuildings(many, "now");
    expect(placed).toHaveLength(8);
    expect(more).toBe(4);
    // Shells give way first: everybody has them.
    expect(placed.filter((p) => p.item.template === "solar_pad")).toHaveLength(5);
    for (const p of placed) { expect(p.x - p.width / 2).toBeGreaterThanOrEqual(0); expect(p.x + p.width / 2).toBeLessThanOrEqual(100); }
    expect(placeRobots(["a", "b", "c", "d", "e"].map((id) => unit(id)))).toMatchObject({ more: 1 });
    expect(placeBuildings([], "now")).toEqual({ placed: [], more: 0 });
  });

  test("a robot far from every building is said to be away", () => {
    expect(kmFromHome(unit("a"), [old])).toBeUndefined();
    expect(kmFromHome(unit("a", { lat: -1.0 }), [old])).toBe(33);
    expect(kmFromHome(unit("a"), [])).toBeUndefined();
  });
});
