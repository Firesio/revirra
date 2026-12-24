import { structureTemplateName } from "@revirra/contract";
import { describe, expect, test } from "vitest";
import * as z from "zod/mini";
import type { Canvas2DSink } from "../../app/game/canvas-port.js";
import { drawFx } from "../../app/game/overlay/building-fx.js";
import type { Frame } from "../../app/game/overlay/marks.js";
import { conditionOf, gaugesOf, joinedWith, reachText, STRUCTURE_NOTE } from "../../app/game/structure-facts.js";
import type { StructureTemplate, StructureView } from "../../app/game/types.js";
import { cell } from "./samples.js";

const TEMPLATES: readonly StructureTemplate[] = Object.keys(STRUCTURE_NOTE).map((id) => z.parse(structureTemplateName, id));

const building = (template: StructureTemplate, more: Partial<StructureView> = {}): StructureView => ({
  id: `s-${template}`, template, ownerUnitId: "u1", ownerNodeId: "n1", tier: 1, allowedNodes: [], status: "OPERATIONAL", progressPct: 100, integrityPct: 100, levelPct: 70, ...more,
});

/** Every drawing call of one picture, as text. */
function drawn(template: StructureTemplate, timeMs: number, still = false): string {
  const calls: unknown[][] = [];
  const record = new Proxy({}, { get: (_t, key) => (...args: unknown[]) => { calls.push([key, ...args]); } });
  const isSink = (value: object): value is Canvas2DSink => value === record;
  if (!isSink(record)) throw new Error("unreachable");
  const frame: Frame = { ctx: record, width: 800, height: 600, timeMs, still, textScale: 1, taken: [] };
  for (const layer of ["under", "over"] as const) drawFx(layer, frame, { x: 100, y: 100, top: 40, size: 90, rx: 40 }, building(template));
  return JSON.stringify(calls);
}

describe("what a running building gives off", () => {
  test("each kind has a sign of its own, and every number in it can be drawn", () => {
    // Some rest between two sparks, so several moments are looked at together.
    const pictures = TEMPLATES.map((t) => [0, 130, 470, 910, 1700].map((ms) => drawn(t, ms)).join());
    expect(new Set(pictures).size).toBe(TEMPLATES.length);
    for (const picture of pictures) { expect(picture).not.toMatch(/null|NaN/); expect(picture).toMatch(/beginPath|setRadialGradientFill/); }
  });

  test("it moves, unless the viewer asked for less motion", () => {
    for (const t of TEMPLATES) {
      expect(new Set([0, 130, 470, 910, 1700, 2900].map((ms) => drawn(t, ms))).size).toBeGreaterThan(1);
      expect(drawn(t, 100, true)).toBe(drawn(t, 2900, true));
    }
  });
});

describe("what the panel of a building says", () => {
  test("its condition in words", () => {
    expect(conditionOf(building("solar_pad", { isIdle: true }), true)).toEqual({ text: "Dark until sunrise", isWell: false });
    expect(conditionOf(building("wind_turbine", { isIdle: true }), true).text).toBe("Standing still");
    expect(conditionOf(building("wind_turbine", { status: "IN_PROGRESS", progressPct: 40 }), false).text).toBe("Building, 40%");
    expect(conditionOf(building("wind_turbine"), false)).toEqual({ text: "Running", isWell: true });
  });

  test("gauges with an end are bars, the others numbers; what is held is said roughly", () => {
    expect(gaugesOf([{ kind: "charge_kwh", amount: 40, most: 80 }])).toMatchObject([{ value: "about 40 of 80 kWh", pct: 50 }]);
    expect(gaugesOf([{ kind: "dig_kg_h", amount: 21.4, most: 25, material: "copper" }])).toMatchObject([{ value: "21.4 kg/h Copper" }]);
    expect(gaugesOf([{ kind: "range_km", amount: 0 }])[0]?.value).toBe("Silent");
    expect(gaugesOf([{ kind: "soil_needed", amount: 0.9, most: 0.5 }])[0]?.pct).toBe(100);
  });

  test("how far it works, and with whom it is joined", () => {
    expect(reachText({ kind: "field", cells: ["a", "b"] })).toBe("Cleans the air over 2 cells");
    expect(reachText({ kind: "radio", cells: [], radiusKm: 41.2 })).toBe("Carries calls 41 km over flat ground");
    const there = cell("b", 0, 0, { structures: [building("power_line", { id: "s2" })] });
    const wire = { kind: "power" as const, isLive: true, from: { h3Index: "a", structureId: "s1", lat: 0, lon: 0 }, to: { h3Index: "b", structureId: "s2", lat: 0, lon: 0 } };
    expect(joinedWith("s1", [wire], new Map([["b", there]]), []).map((j) => j.st.id)).toEqual(["s2"]);
    expect(joinedWith("s9", [wire], new Map([["b", there]]), [])).toEqual([]);
  });
});
