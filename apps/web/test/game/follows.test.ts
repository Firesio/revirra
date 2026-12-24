import { describe, expect, test } from "vitest";
import { MISSION_IDEAS } from "../../app/game/draft.js";
import { hasNews, headlineMoment, MAX_FOLLOWED, newsOf, parseFollows, toggled } from "../../app/game/follows.js";
import { wordAndDeed } from "../../app/game/promise.js";
import { pairsOf, relationLines } from "../../app/game/relations.js";
import { talksOf } from "../../app/game/talk.js";
import type { MomentView, RelationView, StoryMomentView, UnitDetail } from "../../app/game/types.js";
import { unit } from "./samples.js";

const robot = { unitId: "u1", callsign: "OWL" };
const moment = (id: string, epochMin: number, more: Partial<MomentView> = {}): MomentView => ({ id, kind: "built", epochMin, epochLabel: "Day 1 · 10:00", title: id, lat: 0, lon: 0, ...more });
const detail = (moments: readonly MomentView[], isLost = false): UnitDetail => ({ unitId: "u1", plates: [], contacts: [], timeline: [], directives: [], moments, isLost });

describe("following a robot without an account", () => {
  test("a press follows, another lets go, and the list stays short", () => {
    const one = toggled([], robot);
    expect(one).toEqual([robot]);
    expect(toggled(one, robot)).toEqual([]);
    const many = Array.from({ length: 9 }, (_, i) => ({ unitId: `u${String(i)}`, callsign: "X" })).reduce(toggled, []);
    expect(many).toHaveLength(MAX_FOLLOWED);
    expect(many.at(-1)?.unitId).toBe("u8");
    for (const raw of [null, "", "{", '[{"unitId":1}]']) expect(parseFollows(raw)).toEqual([]);
  });

  test("only what happened since is news, told from the beginning", () => {
    const news = newsOf(robot, detail([moment("c", 300), moment("b", 200), moment("a", 100)]), 150);
    expect(news.moments.map((m) => m.id)).toEqual(["b", "c"]);
    expect(hasNews([news])).toBe(true);
    expect(hasNews([newsOf(robot, detail([moment("a", 100)]), 150)])).toBe(false);
    expect(newsOf(robot, null, 0)).toMatchObject({ isLost: false, moments: [] });
  });

  test("a loss is said first, then words, then whatever came last", () => {
    const words = { who: "OWL", text: "I stay.", how: "thought" } as const;
    const spoke = newsOf(robot, detail([moment("late", 300), moment("spoke", 200, { words })]), 0);
    expect(headlineMoment([spoke])?.id).toBe("spoke");
    expect(headlineMoment([spoke, newsOf(robot, detail([moment("gone", 100, { kind: "lost" })], true), 0)])?.id).toBe("gone");
    expect(headlineMoment([])).toBeUndefined();
  });
});

describe("a word beside a deed", () => {
  const entry = (id: string, more: Partial<StoryMomentView>): StoryMomentView => ({ id, epochLabel: "Day 1 · 10:00", action: "", thought: "", ...more });

  test("what it said it would do stands beside what it did next, in order", () => {
    const pair = wordAndDeed([entry("3", { action: "Recharging" }), entry("2", { action: "Driving north" }), entry("1", { radio: "OWL to KITE: Copy that. I'll bring you copper at dawn. Stay warm.", radioChannel: "public" })], "OWL");
    expect(pair).toMatchObject({ said: "I'll bring you copper at dawn.", did: ["Driving north", "Recharging"], isPrivate: false });
  });

  test("talk that promises nothing is left alone, and an open promise says so", () => {
    expect(wordAndDeed([entry("2", { action: "Digging" }), entry("1", { radio: "Storm to the west." })], "OWL")).toBeNull();
    expect(wordAndDeed([entry("1", { radio: "On my way." })], "OWL")).toMatchObject({ did: [] });
    expect(wordAndDeed([entry("2", { action: "Digging" }), entry("1", { radio: "Wait for a visitor; we'll both need charge." })], "OWL")).toBeNull();
  });
});

describe("who gets on with whom", () => {
  const relation: RelationView = { nodeIds: ["n1", "n2"], trades: 2, talks: 4, acts: [{ byNodeId: "n2", act: "woken", times: 1 }], lastAt: "Day 1 · 10:00" };

  test("the record and the talk of the same two stand on one card, deeds before mere talk", () => {
    const units = [unit("a"), unit("b", { nodeId: "n2" }), unit("c", { nodeId: "n3" })];
    const line = (id: string, from: string, to: string, epochMin: number) => ({ id, unitId: from, to: [to], text: "X: hello", epochLabel: "Day 1 · 10:00", epochMin, severity: "info" as const });
    const pairs = pairsOf([relation], talksOf([line("2", "c", "a", 20), line("1", "b", "a", 10)], [], units, 30));
    expect(pairs.map((p) => [p.id, p.relation !== undefined, p.talks.length])).toEqual([["n1+n2", true, 1], ["n1+n3", false, 1]]);
    expect(pairsOf([relation], [])).toMatchObject([{ id: "n1+n2", talks: [] }]);
  });

  test("numbers are said as sentences", () => {
    expect(relationLines(relation, (id) => id.toUpperCase())).toEqual(["They traded twice.", "N2 woke a robot of N1 that lay without power once."]);
    expect(relationLines({ ...relation, trades: 0, acts: [] }, (id) => id)).toEqual(["They have only talked so far."]);
  });
});

test("every idea for a mission fits, and none gives the world away as something else", () => {
  for (const { text } of MISSION_IDEAS) {
    expect(text.length).toBeLessThanOrEqual(200);
    expect(text).not.toMatch(/\b(game|player|turn|score|level|xp|class|unlock|quest|win)\b/i);
  }
});
