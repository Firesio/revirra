import { describe, expect, test } from "vitest";
import type { Canvas2DSink } from "../../app/game/canvas-port.js";
import { drawIcon, iconPath, poiIcon, structureIcon } from "../../app/game/icons.js";

describe("icons", () => {
  test("circles, rectangles and lines become one path", () => {
    expect(iconPath("search")).toMatch(/a8 8 0 1 0 16 0/);
    expect(iconPath("chip")).toMatch(/^M0 0/);
    for (const name of ["search", "chip", "dots", "sun", structureIcon("landing_pad"), poiIcon("black_box"), poiIcon("orbital_debris_crater"), poiIcon("supply_drop_pod")] as const) {
      expect(iconPath(name)).not.toMatch(/NaN|undefined|M0 0(M0 0|$)/);
    }
  });

  test("the map draws the same path as the page, centred and never thinner than a hairline", () => {
    const calls: unknown[][] = [];
    const record = new Proxy({}, { get: (_t, key) => (...args: unknown[]) => { calls.push([key, ...args]); } });
    const isSink = (value: object): value is Canvas2DSink => value === record;
    if (!isSink(record)) throw new Error("unreachable");
    drawIcon(record, "bolt", 50, 60, 12, "#fff");
    expect(calls).toEqual([["save"], ["translate", 44, 54], ["scale", 0.5, 0.5], ["setStroke", "#fff", 2.4], ["strokePath", iconPath("bolt")], ["restore"]]);
  });
});
