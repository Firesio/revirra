import { describe, expect, test } from "vitest";
import { closeUpKm, makeView } from "../../app/game/camera.js";
import type { Canvas2DSink } from "../../app/game/canvas-port.js";
import { cellKmAt } from "../../app/game/geo.js";
import { berthsFor, buildingsInOrder, cellScale, drawThings, pictureBox, type Thing } from "../../app/game/overlay/cell-layout.js";
import { liftClear } from "../../app/game/overlay/bubbles.js";
import { pickHit } from "../../app/game/overlay/overlay.js";
import type { HitArea } from "../../app/game/overlay/units.js";
import type { StructureView } from "../../app/game/types.js";

const robot = (unitId: string, isDriving = false): { unitId: string; isDriving: boolean } => ({ unitId, isDriving });
const ids = (berths: readonly { robot: { unitId: string } }[]): string[] => berths.map((b) => b.robot.unitId);

function silentCanvas(): Canvas2DSink {
  const sink = new Proxy({}, { get: () => () => undefined });
  const isSink = (value: object): value is Canvas2DSink => value === sink;
  if (!isSink(sink)) throw new Error("unreachable");
  return sink;
}

describe("the width of a cell", () => {
  test("a watched cell has room for pictures on a computer and on a phone", () => {
    for (const at of [{ lat: 13.7, lon: 100.5 }, { lat: 64.7, lon: 10.5 }, { lat: -33.9, lon: 18.4 }]) {
      for (const [w, h] of [[1280, 800], [1920, 1080], [375, 812], [812, 375]] as const) {
        const view = makeView({ ...at, distKm: closeUpKm(at, w, h) }, w, h);
        expect(cellScale(at, 1 / view.kmPerPx).roomy).toBe(true);
      }
    }
  });

  test("cells are widest in the middle of a grid face and narrowest at its corners", () => {
    expect(cellKmAt({ lat: 64.7, lon: 10.5 })).toBeCloseTo(1.7, 1);
    expect(cellKmAt({ lat: 13.74, lon: 100.6 })).toBeGreaterThan(1.7);
    for (let lat = -80; lat <= 80; lat += 20) for (let lon = -180; lon < 180; lon += 30) expect(Math.abs(cellKmAt({ lat, lon }) - 2.22)).toBeLessThan(0.52);
  });

  test("zooming in moves things apart while pictures stop growing", () => {
    const at = { lat: 13.7, lon: 100.5 };
    const near = cellScale(at, 600 / cellKmAt(at)); const far = cellScale(at, 240 / cellKmAt(at));
    expect(near.widthPx / far.widthPx).toBeCloseTo(2.5);
    expect(near.robotPx / far.robotPx).toBeLessThan(2);
  });
});

describe("several things in one cell", () => {
  test("up to three robots stand side by side; of a larger crew the selected one shows", () => {
    const three = berthsFor([robot("a"), robot("b"), robot("c")], true, null);
    expect(new Set(three.map((b) => `${String(b.place.x)},${String(b.place.y)}`)).size).toBe(3);
    const crowd = [robot("a"), robot("b"), robot("c"), robot("d"), robot("e", true)];
    expect(ids(berthsFor(crowd, true, null))).toEqual(["a", "e"]);
    const [lead] = berthsFor(crowd, true, "c");
    expect(lead?.robot.unitId).toBe("c");
    expect(ids(lead?.crew.map((r) => ({ robot: r })) ?? [])).toEqual(["a", "b", "c", "d"]);
    expect(ids(berthsFor([robot("a"), robot("b")], false, null))).toEqual(["a"]);
  });

});

describe("more buildings than places", () => {
  test("in a crowded cell a landing shell gives way, and the opened building always has a place", () => {
    const st = (id: string, template: StructureView["template"]): StructureView => ({ id, template, ownerUnitId: "u", ownerNodeId: "n", tier: 1, allowedNodes: [], status: "OPERATIONAL", progressPct: 100, integrityPct: 100 });
    const five = [st("pod", "pod_shell"), st("a", "solar_pad"), st("b", "radio_relay"), st("c", "storage_depot"), st("d", "wind_turbine")];
    const order = (openedId: string | null, count = 5): string[] => buildingsInOrder(five.slice(0, count), openedId).map((s) => s.id);
    expect(order(null, 4)).toEqual(["pod", "a", "b", "c"]);
    expect(order(null)).toEqual(["a", "b", "c", "d", "pod"]);
    expect(order("pod")).toEqual(["a", "b", "c", "pod", "d"]);
    expect(order("b")).toEqual(["a", "b", "c", "d", "pod"]);
  });
});

describe("what lies over what", () => {
  test("the nearer thing is drawn last, and lets a selected robot show through only where it covers it", () => {
    const drawn: [string, number][] = [];
    const thing = (id: string, x: number, y: number, isFocus = false): Thing => ({ depth: y, box: pictureBox(x, y, 80), isFocus, draw: (alpha) => { drawn.push([id, alpha]); } });
    drawThings(silentCanvas(), [thing("front", 10, 30), thing("robot", 0, 10, true), thing("behind", 0, 0), thing("beside", 200, 20)]);
    expect(drawn.map(([id]) => id)).toEqual(["behind", "robot", "beside", "front"]);
    expect(drawn.filter(([, alpha]) => alpha < 1).map(([id]) => id)).toEqual(["front"]);
  });

  test("a bubble rises over the pictures behind its robot, unless that takes it too far", () => {
    const bubble = { x: 100, y: 300, w: 200, h: 50 }; const ruin = { x: 170, y: 270, w: 50, h: 60 };
    expect(liftClear(bubble, [])).toEqual(bubble);
    expect(liftClear(bubble, [ruin])).toMatchObject({ x: 100, y: 213 });
    expect(liftClear(bubble, [{ ...ruin, y: 60, h: 260 }])).toEqual(bubble);
  });

  test("pressing the same spot again goes through everything under it", () => {
    const area = (unitId: string, x: number): HitArea => ({ x, y: 0, r: 30, hit: { kind: "unit", unitId } });
    const hits: HitArea[] = [area("a", 0), area("b", 0), { x: 10, y: 0, r: 30, hit: { kind: "structure", h3Index: "cell", structureId: "s1" } }, { x: 12, y: 0, r: 30, hit: { kind: "landmark", h3Index: "cell" } }];
    expect(pickHit(hits, 0, 0)).toMatchObject({ unitId: "a" });
    expect(pickHit(hits, 0, 0, "a")).toMatchObject({ unitId: "b" });
    expect(pickHit(hits, 0, 0, "b")).toMatchObject({ kind: "structure" });
    expect(pickHit(hits, 0, 0, "s1")).toMatchObject({ kind: "landmark" });
    expect(pickHit(hits, 0, 0, "cell")).toMatchObject({ unitId: "a" });
    expect(pickHit(hits, 500, 0)).toBeNull();
  });
});
