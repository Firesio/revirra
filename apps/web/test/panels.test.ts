import { describe, expect, test } from "vitest";
import { whatIsMissing } from "../src/draft.js";
import { fleetToShow } from "../src/fleet.js";
import { edgesOf } from "../src/overlay/outlines.js";
import { cell, unit } from "./samples.js";

const DRAFT = { loadout: "BUILDER", callsign: "", rule: "Come home by dusk.", mission: "Grow something." } as const;

describe("what the panels decide", () => {
  test("the form says what still stops the pod", () => {
    expect(whatIsMissing(DRAFT, "")).toBeNull();
    expect(whatIsMissing(DRAFT, "Lima")).toContain("Choose a place");
    expect(whatIsMissing({ ...DRAFT, mission: "  " }, "")).toContain("mission");
    expect(whatIsMissing({ ...DRAFT, rule: "" }, "")).toContain("rule");
  });

  test("the bar holds one's own robots and those in doubt, not everybody", () => {
    const doubting = unit("u3", { belief: { score: 40, status: "DRIFTING", shadowMuted: false, flags: [] } });
    const groups = fleetToShow([unit("u1"), unit("u2"), doubting], ["u1"]);
    expect(groups.map((g) => [g.title, g.units.map((u) => u.unitId)])).toEqual([["Yours", ["u1"]], ["In doubt", ["u3"]]]);
    expect(fleetToShow([unit("u2")], [])).toEqual([]);
  });

  test("neighbouring cells share their corners, so the lines close", () => {
    // Seven cells about 2.4 km apart: one in the middle and its ring.
    const step = 2.4 / 111.2;
    const ring = [0, 1, 2, 3, 4, 5].map((i) => cell(`r${String(i)}`, step * Math.sin((i * Math.PI) / 3), step * Math.cos((i * Math.PI) / 3)));
    const edges = edgesOf(new Map([cell("mid", 0, 0), ...ring].map((c) => [c.h3Index, c])));
    expect(edges).toHaveLength(42);
    const near = (a: { lat: number; lon: number }, b: { lat: number; lon: number }): boolean => Math.hypot(a.lat - b.lat, a.lon - b.lon) < step / 100;
    for (const side of edges.slice(0, 6)) {
      expect(edges.slice(6).some((e) => (near(e.a, side.a) && near(e.b, side.b)) || (near(e.a, side.b) && near(e.b, side.a)))).toBe(true);
    }
  });
});
