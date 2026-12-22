import { expect, it } from "vitest";
import { resolveViewTier } from "../src/camera.js";
import { cameraForCharted, HEX_RADIUS } from "../src/renderer-geometry.js";
import { drawResolvedLabels } from "../src/renderer-labels.js";
import { clusterUnits, pickClusterAtScreen } from "../src/unit-clusters.js";
import { fitViewFor, pinRadius, screenForm, viewSplit } from "../src/view-scale.js";
import { createDemoBootstrap } from "./demo-sector.js";

const DEMO_SECTOR = createDemoBootstrap();
const SCREENS = [[1440, 900], [1024, 768], [390, 844], [844, 390]] as const;
const charted = DEMO_SECTOR.cells.filter((c) => c.explored);
const centre = charted[Math.floor(charted.length / 2)];
const few = charted.filter((c) => centre !== undefined && Math.hypot(c.q - centre.q, c.r - centre.r) < 1.2);

it("tells a phone on its side from a narrow and a wide screen", () => {
  expect(SCREENS.map(([w, h]) => screenForm(w, h))).toEqual(["wide", "wide", "narrow", "short"]);
});

it("opens each view inside its own zoom range on every screen, for a young and a grown sector", () => {
  for (const [w, h] of SCREENS) {
    for (const cells of [[], few, DEMO_SECTOR.cells]) {
      const split = viewSplit(cells, w, h);
      for (const tier of ["regional", "tactical"] as const) {
        const cam = cameraForCharted([], cells, fitViewFor(tier, split, w, h));
        expect(resolveViewTier(cam.zoom, split), `${tier} ${String(w)}x${String(h)} ${String(cells.length)} cells`).toBe(tier);
      }
    }
  }
});

it("shows a sector of a few cells large enough to read in the sector view", () => {
  const split = viewSplit(few, 1440, 900);
  const cam = cameraForCharted([], few, fitViewFor("regional", split, 1440, 900));
  expect(HEX_RADIUS * cam.zoom).toBeGreaterThan(48);
});

it("keeps every pin apart, counts every robot once and leads with the one in trouble", () => {
  const base = DEMO_SECTOR.units[0];
  if (!base || !centre) throw new Error("demo sector is empty");
  const units = Array.from({ length: 12 }, (_, i) => {
    const cell = charted[(i * 5) % charted.length] ?? centre;
    return { ...base, unitId: `u${String(i)}`, q: cell.q, r: cell.r, h3Index: cell.h3Index, belief: { score: i === 7 ? 30 : 100, status: i === 7 ? "AWAKENED" as const : "IMMERSIVE" as const, shadowMuted: false, flags: [] } };
  });
  const camera = { x: 0, y: 0, zoom: 0.36 };
  const clusters = clusterUnits(units, camera, 390, 844);
  expect(clusters.flatMap((c) => c.units.map((u) => u.unitId)).sort()).toEqual(units.map((u) => u.unitId).sort());
  const troubled = clusters.find((c) => c.units.some((u) => u.unitId === "u7"));
  expect(troubled?.lead.unitId).toBe("u7");
  if (!troubled) return;
  expect(pickClusterAtScreen(units, camera, 390, 844, troubled.x + pinRadius(camera.zoom) * 0.5, troubled.y)?.lead.unitId).toBe("u7");
});

it("names nothing that is outside the screen and flips a name when its first place is taken", () => {
  const drawn: { text: string; y: number }[] = [];
  const noop = (): void => undefined;
  const ctx = {
    clearRect: noop, fillRect: noop, strokeRect: noop, beginPath: noop, closePath: noop, moveTo: noop, lineTo: noop, arc: noop, ellipse: noop, roundRect: noop,
    fill: noop, stroke: noop, setFill: noop, setStroke: noop, setFont: noop, measureTextWidth: (t: string) => t.length * 7,
    fillText: (text: string, _x: number, y: number) => { drawn.push({ text, y }); },
  };
  const label = { accent: "#fff", bg: "#000", textColor: "#fff" };
  drawResolvedLabels(ctx, [
    { ...label, x: 900, y: 300, text: "OUTSIDE", priority: 90 },
    { ...label, x: 400, y: 300, altY: 200, text: "FLIPPED", priority: 40 },
  ], 800, 600, 1, [{ x: 350, y: 285, w: 100, h: 30 }]);
  expect(drawn.map((d) => d.text)).toEqual(["FLIPPED"]);
  expect(drawn[0]?.y).toBeLessThan(220);
});
