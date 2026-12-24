import { describe, expect, test } from "vitest";
import { whatIsMissing } from "../../app/game/draft.js";
import { shapesOf, sidesOf } from "../../app/game/overlay/outlines.js";
import { cell } from "./samples.js";

const DRAFT = { loadout: "BUILDER", callsign: "", rule: "Come home by dusk.", mission: "Grow something." } as const;

describe("what the panels decide", () => {
  test("the form says what still stops the pod", () => {
    expect(whatIsMissing(DRAFT, "")).toBeNull();
    expect(whatIsMissing(DRAFT, "Lima")).toContain("Choose a place");
    expect(whatIsMissing({ ...DRAFT, mission: "  " }, "")).toContain("mission");
    expect(whatIsMissing({ ...DRAFT, rule: "" }, "")).toContain("rule");
  });

  test("neighbouring cells share their corners, so the lines close", () => {
    // Seven cells about 2.4 km apart: one in the middle and its ring.
    const step = 2.4 / 111.2;
    const ring = [0, 1, 2, 3, 4, 5].map((i) => cell(`r${String(i)}`, step * Math.sin((i * Math.PI) / 3), step * Math.cos((i * Math.PI) / 3)));
    const shapes = shapesOf(new Map([cell("mid", 0, 0), ...ring].map((c) => [c.h3Index, c])));
    const edges = shapes.flatMap((shape) => sidesOf(shape));
    expect(edges).toHaveLength(42);
    const near = (a: { lat: number; lon: number }, b: { lat: number; lon: number }): boolean => Math.hypot(a.lat - b.lat, a.lon - b.lon) < step / 100;
    for (const side of edges.slice(0, 6)) {
      expect(edges.slice(6).some((e) => (near(e[0], side[0]) && near(e[1], side[1])) || (near(e[0], side[1]) && near(e[1], side[0])))).toBe(true);
    }
    // The border of a holder runs where something else begins: the ring closes the middle in.
    const [mid] = shapes;
    expect(mid && sidesOf(mid, (h3) => h3 !== "r0")).toHaveLength(5);
    expect(mid && sidesOf(mid, (h3) => h3 === undefined)).toHaveLength(0);
  });
});
