import { expect, it } from "vitest";
import {
  MAX_CAMERA_ZOOM,
  MIN_CAMERA_ZOOM,
  clampZoom,
  createFlyToTarget,
  panCameraByScreenDelta,
  pickAutoDirectorTarget,
  resolveViewTier,
  stepCameraFly,
  tierAlphas,
  zoomCameraByWheel,
} from "../src/camera.js";
import { createDemoBootstrap, createDemoHighlights } from "./demo-sector.js";
import { fallbackPlanetOverview } from "../src/planet-data.js";
import { pickPlanetSectorAtScreen } from "../src/renderer-earth.js";
import { equirectToScreen } from "../src/planet-data.js";
import { axialToWorld, cullVisibleHexes, pickHexAtScreen } from "../src/renderer-geometry.js";

it("pans camera inversely by zoom and clamps wheel zoom within bounds", () => {
  const start = { x: 100, y: 200, zoom: 2.0 };
  const panned = panCameraByScreenDelta(start, 40, -20);
  expect(panned.x).toBe(80);
  expect(panned.y).toBe(210);

  let cam = { x: 0, y: 0, zoom: 1.0 };
  for (let i = 0; i < 40; i += 1) cam = zoomCameraByWheel(cam, -120);
  expect(cam.zoom).toBe(MAX_CAMERA_ZOOM);

  for (let i = 0; i < 60; i += 1) cam = zoomCameraByWheel(cam, 120);
  expect(cam.zoom).toBe(MIN_CAMERA_ZOOM);
  expect(clampZoom(Number.NaN)).toBe(1.0);

  // Smooth trackpad micro-deltas should zoom gently (1-3%), not jump 12%
  const base = { x: 0, y: 0, zoom: 1.0 };
  const pinchStep = zoomCameraByWheel(base, -2, undefined, { isPinch: true });
  expect(pinchStep.zoom).toBeGreaterThan(1.01);
  expect(pinchStep.zoom).toBeLessThan(1.03);
  const scrollStep = zoomCameraByWheel(base, -4, undefined, { isPinch: false });
  expect(scrollStep.zoom).toBeGreaterThan(1.005);
  expect(scrollStep.zoom).toBeLessThan(1.02);
});

it("interpolates smooth flyTo easing and jumps instantly when reduced-motion is enabled", () => {
  const sector = createDemoBootstrap();
  const targetCell = sector.cells.find((c) => c.poi?.kind === "bio_vault");
  expect(targetCell).toBeDefined();
  if (targetCell === undefined) return;

  const start = { x: 0, y: 0, zoom: 0.7 };
  const smooth = createFlyToTarget(start, sector, targetCell.h3Index, 1000, false);
  expect(smooth.fly).not.toBeNull();
  if (smooth.fly !== null) {
    const mid = stepCameraFly(smooth.fly, 1325);
    expect(mid.done).toBe(false);
    expect(mid.camera.x).toBeGreaterThan(0);
    const end = stepCameraFly(smooth.fly, 1700);
    expect(end.done).toBe(true);
    const dest = axialToWorld(targetCell.q, targetCell.r);
    expect(end.camera.x).toBeCloseTo(dest.x, 3);
    expect(end.camera.y).toBeCloseTo(dest.y, 3);
  }

  const instant = createFlyToTarget(start, sector, targetCell.h3Index, 1000, true);
  expect(instant.fly).toBeNull();
  const dest = axialToWorld(targetCell.q, targetCell.r);
  expect(instant.camera.x).toBeCloseTo(dest.x, 3);
});

it("picks highest-priority Auto-Director target with storm/vault weighting and rotates away from visited hexes", () => {
  const sector = createDemoBootstrap();
  const highlights = createDemoHighlights().items;

  const first = pickAutoDirectorTarget(sector, highlights, []);
  expect(first).not.toBeNull();
  expect(first?.priority).toBeGreaterThanOrEqual(100);

  const second = pickAutoDirectorTarget(sector, highlights, first ? [first.h3Index] : []);
  expect(second).not.toBeNull();
  expect(second?.h3Index).not.toBe(first?.h3Index);
});

it("allows Orbital Ping hex targeting even into unexplored Fog of War cells", () => {
  const sector = createDemoBootstrap();
  const fogCell = sector.cells.find((c) => !c.explored);
  expect(fogCell).toBeDefined();
  if (fogCell === undefined) return;

  const world = axialToWorld(fogCell.q, fogCell.r);
  const camera = { x: world.x, y: world.y, zoom: 1.0 };
  const visible = cullVisibleHexes(sector.cells, camera, 800, 600, 150);
  const picked = pickHexAtScreen(visible, camera, 400, 300);
  expect(picked?.h3Index).toBe(fogCell.h3Index);
  expect(picked?.explored).toBe(false);
});

it("resolves 3-tier zoom hysteresis, smooth crossfade alphas, and Earth beacon picking", () => {
  expect(resolveViewTier(0.1, 0.62)).toBe("earth");
  expect(resolveViewTier(0.4, 0.62)).toBe("regional");
  expect(resolveViewTier(1.0, 0.62)).toBe("tactical");
  expect(tierAlphas(0.1, 0.62).earth).toBe(1);
  expect(tierAlphas(1.0, 0.62).tactical).toBe(1);
  const planet = fallbackPlanetOverview();
  const sfPt = equirectToScreen(-122.42, 37.77, 1200, 700);
  expect(pickPlanetSectorAtScreen(planet, 1200, 700, sfPt.x, sfPt.y)?.id).toBe("s01-sf-bay");
});
