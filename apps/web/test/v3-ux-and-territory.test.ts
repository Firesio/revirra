import { expect, it } from "vitest";
import {
  clampCameraToBounds,
  classifyWheelIntent,
  computeSectorBounds,
  cycleInputMode,
  isDragDisplacement,
  stepPanInertia,
  stepZoomDamp,
} from "../src/camera.js";
import type { Canvas2DSink } from "../src/canvas-port.js";
import { axialToWorld, cullVisibleHexes } from "../src/renderer-geometry.js";
import { drawTerritoryOverlay, neighborCoordsForEdge, resolveTerritoryColor } from "../src/renderer-territory.js";
import { dispatchKeyboardShortcut, resolveKeyboardShortcut } from "../src/shortcuts.js";
import type { MapHexCell } from "../src/types.js";

function makeCell(q: number, r: number, overrides?: Partial<MapHexCell>): MapHexCell {
  return {
    h3Index: `h3-${String(q)}-${String(r)}`,
    q,
    r,
    lat: 37.7 + r * 0.01,
    lon: -122.4 + q * 0.01,
    elevationM: 20,
    biome: "basin_hardpan",
    isWater: false,
    fordableRuin: false,
    explored: true,
    revealAlpha: 1,
    soilHealth: 0.5,
    biomass: 0.4,
    airPurity: 0.7,
    structures: [],
    ...overrides,
  };
}

function makeFakeCanvasSink(): { readonly sink: Canvas2DSink; readonly strokes: { readonly color: string; readonly width: number; readonly dash: readonly number[] }[]; readonly fills: string[] } {
  let strokeColor = ""; let strokeWidth = 1; let currentDash: readonly number[] = [];
  const strokes: { readonly color: string; readonly width: number; readonly dash: readonly number[] }[] = [];
  const fills: string[] = [];
  const noop = (): void => undefined;
  const sink: Canvas2DSink = {
    setFill: (color) => { fills.push(color); },
    setStroke: (color, width) => { strokeColor = color; strokeWidth = width; },
    setFont: noop, setAlpha: noop, setLineDash: (segments) => { currentDash = [...segments]; },
    save: noop, restore: noop, clearRect: noop, fillRect: noop, strokeRect: noop,
    beginPath: noop, closePath: noop, moveTo: noop, lineTo: noop, arc: noop, ellipse: noop, roundRect: noop, fill: noop,
    stroke: () => { strokes.push({ color: strokeColor, width: strokeWidth, dash: currentDash }); },
    fillText: noop, measureTextWidth: (t) => t.length * 6,
  };
  return { sink, strokes, fills };
}

it("preserves explored bottom-row hexes in ascending depth order when capped", () => {
  const cells: MapHexCell[] = [];
  // Top rows (low depth) are unexplored fog
  for (let r = 0; r < 6; r += 1) {
    for (let q = 0; q < 6; q += 1) {
      cells.push(makeCell(q, r, { explored: false }));
    }
  }
  // Bottom row (high depth) contains explored basecamp near center
  const basecamp = makeCell(3, 6, { explored: true });
  cells.push(basecamp);
  const center = axialToWorld(3, 4);
  const camera = { x: center.x, y: center.y, zoom: 1.0 };

  const visible = cullVisibleHexes(cells, camera, 1200, 900, 12);
  expect(visible.length).toBe(12);
  expect(visible.some((v) => v.cell.h3Index === basecamp.h3Index)).toBe(true);
  for (let i = 1; i < visible.length; i += 1) {
    const prev = visible[i - 1];
    const curr = visible[i];
    if (prev && curr) expect(curr.depth).toBeGreaterThanOrEqual(prev.depth);
  }
});

it("classifies trackpad swipe, pinch, and mouse wheel intents accurately", () => {
  // Pinch (ctrlKey/metaKey) always zooms in every mode
  expect(classifyWheelIntent({ deltaX: 0, deltaY: -8, ctrlKey: true, metaKey: false, deltaMode: 0 }, "auto")).toBe("zoom");
  expect(classifyWheelIntent({ deltaX: 0, deltaY: -8, ctrlKey: false, metaKey: true, deltaMode: 0 }, "trackpad")).toBe("zoom");
  // Explicit modes
  expect(classifyWheelIntent({ deltaX: 0, deltaY: 120, ctrlKey: false, metaKey: false, deltaMode: 0 }, "trackpad")).toBe("pan");
  expect(classifyWheelIntent({ deltaX: 12, deltaY: 8, ctrlKey: false, metaKey: false, deltaMode: 0 }, "mouse")).toBe("zoom");
  // Auto mode heuristics
  expect(classifyWheelIntent({ deltaX: 14, deltaY: 0, ctrlKey: false, metaKey: false, deltaMode: 0 }, "auto")).toBe("pan");
  expect(classifyWheelIntent({ deltaX: 0, deltaY: -18, ctrlKey: false, metaKey: false, deltaMode: 0 }, "auto")).toBe("pan");
  expect(classifyWheelIntent({ deltaX: 0, deltaY: 100, ctrlKey: false, metaKey: false, deltaMode: 0 }, "auto")).toBe("zoom");
  expect(classifyWheelIntent({ deltaX: 0, deltaY: -120, ctrlKey: false, metaKey: false, deltaMode: 0 }, "auto")).toBe("zoom");
  expect(classifyWheelIntent({ deltaX: 0, deltaY: 3, ctrlKey: false, metaKey: false, deltaMode: 1 }, "auto")).toBe("zoom");
  expect(cycleInputMode("auto")).toBe("trackpad");
  expect(cycleInputMode("trackpad")).toBe("mouse");
  expect(cycleInputMode("mouse")).toBe("auto");
});

it("measures click-vs-drag by total displacement, damps zoom, decays inertia, and clamps bounds", () => {
  expect(isDragDisplacement(100, 100, 104, 104)).toBe(false);
  expect(isDragDisplacement(100, 100, 105, 104)).toBe(true);
  expect(isDragDisplacement(100, 100, 100, 106)).toBe(false);
  expect(isDragDisplacement(100, 100, 100, 107)).toBe(true);

  const damped = stepZoomDamp(
    { x: 0, y: 0, zoom: 1.0 },
    { targetZoom: 1.5, anchorSx: 400, anchorSy: 300, width: 800, height: 600 },
    32,
  );
  expect(damped.done).toBe(false);
  expect(damped.camera.zoom).toBeGreaterThan(1.1);
  expect(damped.camera.zoom).toBeLessThan(1.5);

  const inertia = stepPanInertia({ x: 0, y: 0, zoom: 1.0 }, { vx: 0.6, vy: 0 }, 16);
  expect(inertia.done).toBe(false);
  expect(inertia.camera.x).toBeLessThan(0);
  expect(inertia.velocity.vx).toBeLessThan(0.6);

  const bounds = computeSectorBounds([makeCell(0, 0), makeCell(4, 4)]);
  const clamped = clampCameraToBounds({ x: 99999, y: -99999, zoom: 1.0 }, bounds);
  expect(clamped.x).toBe(bounds.maxX);
  expect(clamped.y).toBe(bounds.minY);
});

it("draws territory perimeter edges only along borders and dashed cyan connectors for allied grid tags", () => {
  const c0 = makeCell(2, 2, { territoryNodeId: "node-alpha", territoryColor: "#2dd4bf", territoryGridTag: "BAY-COMPACT" });
  const [eastQ, eastR] = neighborCoordsForEdge(2, 2, 0);
  const c1 = makeCell(eastQ, eastR, { territoryNodeId: "node-alpha", territoryColor: "#2dd4bf", territoryGridTag: "BAY-COMPACT" });
  const c2 = makeCell(5, 2, { territoryNodeId: "node-beta", territoryColor: "#f59e0b", territoryGridTag: "BAY-COMPACT" });
  const all = [c0, c1, c2];
  const center = axialToWorld(3, 2);
  const cam = { x: center.x, y: center.y, zoom: 1.0 };

  const fake = makeFakeCanvasSink();
  drawTerritoryOverlay(fake.sink, all, cam, 1200, 800, { tactical: true, showTerritory: true });
  // c0 and c1 share 1 internal edge -> 5 + 5 = 10 perimeter edges for node-alpha
  const alphaEdges = fake.strokes.filter((s) => s.color === "#2dd4bf" && s.dash.length === 0);
  const betaEdges = fake.strokes.filter((s) => s.color === "#f59e0b" && s.dash.length === 0);
  const connectors = fake.strokes.filter((s) => s.color === "#22d3ee" && s.dash.length === 2);
  expect(alphaEdges.length).toBe(10);
  expect(betaEdges.length).toBe(6);
  expect(connectors.length).toBe(1);

  const hidden = makeFakeCanvasSink();
  drawTerritoryOverlay(hidden.sink, all, cam, 1200, 800, { tactical: true, showTerritory: false });
  expect(hidden.strokes.length).toBe(0);
  expect(resolveTerritoryColor("node-x")).toMatch(/^#/);
});

it("maps WASD, Arrow keys, and 0 reset shortcut", () => {
  expect(resolveKeyboardShortcut({ key: "0" })).toBe("reset_camera");
  expect(resolveKeyboardShortcut({ key: "w" })).toBe("pan_up");
  expect(resolveKeyboardShortcut({ key: "ArrowDown" })).toBe("pan_down");
  expect(resolveKeyboardShortcut({ key: "A" })).toBe("pan_left");
  expect(resolveKeyboardShortcut({ key: "ArrowRight" })).toBe("pan_right");

  const pans: [number, number][] = [];
  dispatchKeyboardShortcut({ key: "d" }, {
    onToggleAutoDirector: () => undefined,
    onToggleHighlights: () => undefined,
    onEscapeDismiss: () => undefined,
    onResetCamera: () => undefined,
    onPan: (dx, dy) => pans.push([dx, dy]),
  });
  expect(pans.length).toBe(1);
  expect(pans[0]?.[0]).toBeLessThan(0);
});
