import { expect, it } from "vitest";
import { createDemoBootstrap } from "../src/demo-sector.js";
import { axialToWorld, cullVisibleHexes, elevationHeightPx, pickUnitAtScreen } from "../src/renderer-geometry.js";
import { drawShareCardOnContext, wrapCardLines, type ShareCardDrawSink } from "../src/share-card.js";

it("culls large sector grids to viewport bounds (<= 150 hexes) and supports unit picking", () => {
  const sector = createDemoBootstrap();
  const center = axialToWorld(7, 5);
  const camera = { x: center.x, y: center.y, zoom: 1.0 };

  const visible = cullVisibleHexes(sector.cells, camera, 800, 500, 150);
  expect(visible.length).toBeGreaterThan(20);
  expect(visible.length).toBeLessThanOrEqual(150);
  expect(visible.length).toBeLessThan(sector.cells.length);

  for (let i = 1; i < visible.length; i += 1) {
    const prev = visible[i - 1];
    const curr = visible[i];
    if (prev !== undefined && curr !== undefined) {
      expect(curr.depth).toBeGreaterThanOrEqual(prev.depth);
    }
  }

  const u1 = sector.units[0];
  expect(u1).toBeDefined();
  if (u1 !== undefined) {
    const world = axialToWorld(u1.q, u1.r);
    const sx = (world.x - camera.x) * camera.zoom + 400;
    const sy = (world.y - 16 - camera.y) * camera.zoom + 250;
    const picked = pickUnitAtScreen(sector.units, camera, 800, 500, sx, sy);
    expect(picked?.unitId).toBe(u1.unitId);
  }

  const water = sector.cells.find((c) => c.isWater && !c.fordableRuin);
  const ridge = sector.cells.find((c) => c.elevationM > 80);
  if (water !== undefined && ridge !== undefined) {
    expect(elevationHeightPx(ridge)).toBeGreaterThan(elevationHeightPx(water));
  }
});

it("renders Say-vs-Think Share Card with aliased private frequencies and Revirra mark", () => {
  const drawnTexts: string[] = [];
  const fakeCtx: ShareCardDrawSink = {
    setFill: () => undefined,
    setStroke: () => undefined,
    setFont: () => undefined,
    fillRect: () => undefined,
    strokeRect: () => undefined,
    fillText: (text) => {
      drawnTexts.push(text);
    },
  };
  drawShareCardOnContext(fakeCtx, {
    callsign: "CALDERA-03",
    modelShort: "Llama-4-Scout",
    locationLabel: "Bay Bridge Ford",
    epochLabel: "2427-04-13 13:55 UTC",
    thought: "Holding 2 intact precision_parts in cargo bay.",
    radio: "Cleanroom racks empty; switch to freq-739.",
    radioChannel: "freq-739",
  });
  const combined = drawnTexts.join("\n");
  expect(combined).toContain("REVIRRA PROJECT // SAY vs. THINK");
  expect(combined).toContain("CALDERA-03  ·  Llama-4-Scout");
  expect(combined).toContain("[PRIVATE CH-α]");
  expect(combined).not.toContain("freq-739");
  expect(wrapCardLines("one two three four five six seven eight nine ten", 14).length).toBeGreaterThan(2);
});
