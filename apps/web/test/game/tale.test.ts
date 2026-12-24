import { describe, expect, test } from "vitest";
import { iconPath } from "../../app/game/icons.js";
import { drawTaleCard } from "../../app/game/tale-card.js";
import { endingOf, nextTale, openingTale, parseSeen, sceneIcon, sceneTimes, withSeen } from "../../app/game/tale.js";
import type { SceneView, TaleView } from "../../app/game/types.js";
import { applyDiff } from "../../app/game/world-state.js";
import { world } from "./samples.js";

const tale = (id: string, more: Partial<TaleView> = {}): TaleView => ({
  id, title: `How ${id} was lost`, theme: "trouble", ending: "lost", cast: [{ unitId: "u1", callsign: "SOLVANE-S", color: "#f00" }, { unitId: "u2", callsign: "SOLVANE-X", color: "#0f0" }],
  isWithin: true, openedLabel: "Day 1 · 10:00", lastMin: 900, lastLabel: "Day 1 · 15:00", scenes: 4, ...more,
});
const scene = (id: string, text = ""): SceneView => ({ id, kind: "said", epochMin: 0, epochLabel: "Day 1 · 10:00", lat: 0, lon: 0, place: "Nairobi", title: "SOLVANE-X to SOLVANE-S", ...(text ? { words: { who: "SOLVANE-X", text, how: "said" } } : {}) });

describe("playing a story", () => {
  test("a scene stays as long as it takes to read, and a long story still ends within a minute", () => {
    const [short = 0, long = 0] = sceneTimes([scene("a"), scene("b", "word ".repeat(30))]);
    expect(short).toBeGreaterThanOrEqual(4000);
    expect(long).toBeGreaterThan(short * 2);
    const whole = sceneTimes(Array.from({ length: 10 }, (_, i) => scene(String(i), "word ".repeat(60))));
    expect(whole.reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(60_000);
    expect(Math.min(...whole)).toBeGreaterThanOrEqual(4000);
    expect(sceneTimes([])).toEqual([]);
  });

  test("only one of the strongest three opens by itself, and only once", () => {
    const tales = ["a", "b", "c", "d"].map((id) => tale(id));
    expect(openingTale(tales, [])?.id).toBe("a");
    expect(openingTale(tales, ["a"])?.id).toBe("b");
    expect(openingTale(tales, ["a", "b", "c"])).toBeUndefined();
    expect(openingTale([], [])).toBeUndefined();
  });

  test("one story leads to the next unseen one, and round again once all were seen", () => {
    const tales = ["a", "b", "c"].map((id) => tale(id));
    expect(nextTale(tales, ["a", "b"], "b")?.id).toBe("c");
    expect(nextTale(tales, ["a", "b", "c"], "c")?.id).toBe("a");
    expect(nextTale([tale("a")], ["a"], "a")).toBeUndefined();
    expect(nextTale([], [], "gone")).toBeUndefined();
  });

  test("what was seen is remembered once, and a spoilt note is none", () => {
    expect(withSeen(["a", "b"], "a")).toEqual(["b", "a"]);
    expect(withSeen(Array.from({ length: 70 }, (_, i) => String(i)), "x")).toHaveLength(60);
    for (const raw of [null, "", "{", "[1]"]) expect(parseSeen(raw)).toEqual([]);
  });
});

describe("how a story is shown", () => {
  test("a story that simply ended claims no ending, and a new kind of scene still has a sign", () => {
    expect(endingOf(tale("a", { ending: "quiet" }))).toBeUndefined();
    expect(endingOf(tale("a"))?.tone).toBe("lost");
    for (const kind of ["lost", "vault_left", "something new"]) expect(iconPath(sceneIcon(kind))).not.toBe("");
    expect(iconPath("play")).not.toMatch(/undefined|NaN/);
    expect(iconPath("eye")).not.toMatch(/undefined|NaN/);
  });

  test("the list of stories is replaced as a whole", () => {
    const before = world({ tales: [tale("a"), tale("b")] });
    const diff = { type: "WORLD_DIFF", epochMin: 610, subtick: 201 } as const;
    expect(applyDiff(before, diff).tales).toHaveLength(2);
    expect(applyDiff(before, { ...diff, tales: [tale("b")] }).tales?.map((t) => t.id)).toEqual(["b"]);
  });

  test("its picture carries the name, the line and how it ended", () => {
    const texts: string[] = []; const nothing = (): void => undefined;
    const sink = { setFill: nothing, setStroke: nothing, setFont: nothing, fillRect: nothing, strokeRect: nothing, fillText: (t: string) => { texts.push(t); } };
    drawTaleCard(sink, tale("SOLVANE-S", { quote: { who: "SOLVANE-X", text: "SOLVANE-S: I can't come.", how: "said" } }), "example.test");
    expect(texts).toEqual(expect.arrayContaining(["How SOLVANE-S was lost", "Lost for good  ·  Day 1 · 15:00", "SOLVANE-X said over the radio", "“I can't come.”"]));
  });
});
