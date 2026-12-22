import { describe, expect, test } from "vitest";
import { type Camera, dragTo, flightAt, GLOBE_DIST_KM, makeView, MIN_DIST_KM, pitchFor, planFlight, project, unproject, zoomAt } from "../../app/game/camera.js";
import { distanceKm } from "../../app/game/geo.js";
import { isLandTile, tileAt, tileKey, wantedTiles } from "../../app/game/earth/tile-atlas.js";

const PLACES: readonly Camera[] = [
  { lat: 0, lon: 0, distKm: GLOBE_DIST_KM }, { lat: -33.4, lon: -70.6, distKm: 1500 }, { lat: 64.1, lon: -21.9, distKm: 260 }, { lat: -17.7, lon: 179.9, distKm: 26 },
];

describe("one camera from the globe down to a robot", () => {
  test("a pixel and the ground under it belong together at every distance", () => {
    for (const camera of PLACES) {
      const view = makeView(camera, 1200, 800);
      const ground = unproject(view, 700, 450);
      expect(ground).not.toBeNull();
      if (!ground) continue;
      const back = project(view, ground);
      expect(back.visible).toBe(true);
      expect(Math.hypot(back.x - 700, back.y - 450)).toBeLessThan(0.5);
    }
  });

  test("the far side is hidden and the corner of the globe view is sky", () => {
    const view = makeView({ lat: 0, lon: 0, distKm: GLOBE_DIST_KM }, 1200, 800);
    expect(project(view, { lat: 0, lon: 180 }).visible).toBe(false);
    expect(unproject(view, 2, 2)).toBeNull();
  });

  test("dragging and zooming keep the same ground under the finger", () => {
    const view = makeView({ lat: 41.9, lon: 12.5, distKm: 300 }, 390, 800);
    const grabbed = unproject(view, 100, 300);
    const dragged = makeView(dragTo(view, { x: 100, y: 300 }, { x: 240, y: 420 }), 390, 800);
    const zoomed = makeView(zoomAt(view, 2.5, { x: 100, y: 300 }), 390, 800);
    if (!grabbed) throw new Error("no ground");
    expect(distanceKm(grabbed, unproject(dragged, 240, 420) ?? { lat: 0, lon: 0 })).toBeLessThan(0.5);
    expect(distanceKm(grabbed, unproject(zoomed, 100, 300) ?? { lat: 0, lon: 0 })).toBeLessThan(0.5);
  });

  test("a flight ends exactly where it was sent, across the date line too", () => {
    const flight = planFlight({ lat: 35, lon: 170, distKm: 30 }, { lat: 40, lon: -170, distKm: 30 }, 1000);
    const middle = flightAt(flight, 1000 + flight.durationMs / 2).camera;
    expect(middle.distKm).toBeGreaterThan(200);
    expect(Math.abs(middle.lon)).toBeGreaterThan(165);
    expect(flightAt(flight, 1000 + flight.durationMs)).toEqual({ camera: { lat: 40, lon: -170, distKm: 30 }, done: true });
    expect(zoomAt(makeView({ lat: 0, lon: 0, distKm: 10 }, 400, 400), 100, { x: 200, y: 200 }).distKm).toBe(MIN_DIST_KM);
    expect(pitchFor(GLOBE_DIST_KM)).toBe(0);
  });
});

describe("terrain tiles", () => {
  test("none are wanted from far off, few close by, and never one of open sea", () => {
    expect(wantedTiles(makeView({ lat: 0, lon: 20, distKm: GLOBE_DIST_KM }, 1200, 800))).toEqual([]);
    const close = wantedTiles(makeView({ lat: -1.3, lon: 36.9, distKm: 26 }, 1200, 800));
    expect(close.map(tileKey)).toContain("s05e035");
    expect(close.length).toBeLessThanOrEqual(9);
    expect(isLandTile(tileAt({ lat: -30, lon: -120 }))).toBe(false);
  });
});
