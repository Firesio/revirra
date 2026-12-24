/** Things an agent could check against its own knowledge of the Earth. */

import { env } from "cloudflare:test";
import { buildGroundCell, districtOf } from "@revirra/kernel";
import { cellToChildren, cellToLatLng, cellToParent, gridDisk, isValidCell } from "h3-js";
import { expect, test } from "vitest";
import { translateMcpToolCall } from "../../server/world/mcp-tool-bridge.ts";
import { cellAt, cellCentre, cellsWithin, distanceKm, pointAway, siteOf } from "../../server/world/earth-grid.ts";
import { PlaceNames } from "../../server/world/place-names.ts";
import { TerrainTiles } from "../../server/world/terrain-tiles.ts";
import { HOME_H3, NEAR_H3, makeKernel } from "./world-fixtures.ts";

const tiles = new TerrainTiles(env.ASSETS);

test("telemetry names valid H3 cells, their true position and the local time of day", () => {
  const { telemetry } = makeKernel().readTelemetry("unit-01");
  const ids = [...telemetry.matchAll(/h3:([0-9a-f]{15})/g)].map((m) => m[1] ?? "");
  expect(ids.length).toBeGreaterThan(3);
  for (const id of ids) expect(isValidCell(id), id).toBe(true);
  const [lat, lon] = cellToLatLng(HOME_H3);
  const [, south = "0", east = "0"] = /POSITION: ([\d.]+)°S, ([\d.]+)°E/.exec(telemetry) ?? [];
  expect(Number(south)).toBeCloseTo(-lat, 2);
  expect(Number(east)).toBeCloseTo(lon, 2);
  const [, utc = "0", solar = "0"] = /T?(\d\d):\d\d UTC \((\d\d):\d\d local solar\)/.exec(telemetry) ?? [];
  const ahead = (Number(solar) - Number(utc) + 24) % 24;
  expect(Math.abs(ahead - lon / 15)).toBeLessThan(1.5);
});

test("the ground has the height and water of the real Earth", async () => {
  const places = [
    { lat: 27.99, lon: 86.92, min: 5_500, max: 8_900, land: true },
    { lat: 31.5, lon: 35.5, min: -480, max: -350, land: true },
    { lat: 0, lon: -140, min: -7_000, max: -1_000, land: false },
    { lat: 23.4, lon: 5.6, min: 300, max: 2_900, land: true },
  ];
  const ground = await tiles.sample(places);
  places.forEach((p, i) => {
    expect(ground[i]?.isLand).toBe(p.land);
    expect(ground[i]?.elevationM).toBeGreaterThan(p.min);
    expect(ground[i]?.elevationM).toBeLessThan(p.max);
  });
});

test("places are named after what really stands nearby, on every continent", async () => {
  const names = await PlaceNames.load(env.ASSETS);
  expect(names.describe({ lat: -33.87, lon: 151.21 })).toBe("ruins of Sydney, Australia and New Zealand");
  expect(names.describe({ lat: 6.45, lon: 3.4 })).toMatch(/^ruins of Lagos, Western Africa$/);
  expect(names.describe({ lat: 41.9, lon: -87.65 })).toContain("Chicago, Northern America");
  expect(names.describe(pointAway({ lat: 48.86, lon: 2.35 }, 60, 90))).toMatch(/km \w+ of .+, Western Europe$/);
  expect(names.describe({ lat: -48.9, lon: -123.4 })).toBe("far from any charted settlement");
});

test("cells are 2.4 km apart and distances hold across the date line", () => {
  const near = distanceKm(cellCentre(HOME_H3), cellCentre(NEAR_H3));
  expect(near).toBeGreaterThan(1.9);
  expect(near).toBeLessThan(3);
  const west = pointAway({ lat: -17, lon: 179.9 }, 40, 90);
  expect(west.lon).toBeLessThan(-179);
  expect(distanceKm({ lat: -17, lon: 179.9 }, west)).toBeCloseTo(40, 0);
  expect(siteOf(HOME_H3).neighbors).toHaveLength(6);
});

test("travel commands take a cell or coordinates and explain what they cannot do", () => {
  const { state } = makeKernel();
  const unit = state.agents["unit-01"];
  if (!unit) throw new Error("missing unit");
  const call = (tool: string, args: Record<string, unknown>) => translateMcpToolCall(tool, args, state, unit);
  expect(call("navigate", { target_h3: `h3:${NEAR_H3}` })).toEqual({ tool: "navigate", targetH3: NEAR_H3 });
  expect(call("navigate", { ...cellCentre(NEAR_H3) })).toEqual({ tool: "navigate", targetH3: NEAR_H3 });
  expect(call("lift", { lat: 51.5, lon: -0.1 })).toEqual({ tool: "lift", targetH3: cellAt({ lat: 51.5, lon: -0.1 }) });
  expect(JSON.stringify(call("navigate", { lat: 51.5, lon: -0.1 }))).toContain("use lift for long distances");
  expect(JSON.stringify(call("navigate", { target_h3: "hx-211" }))).toContain("no such place");
  expect(cellsWithin(HOME_H3, 1)).toHaveLength(7);
});

test("names that other chassis will read are plain names", () => {
  const { state } = makeKernel();
  const unit = state.agents["unit-01"];
  if (!unit) throw new Error("missing unit");
  const call = (tool: string, args: Record<string, unknown>) => translateMcpToolCall(tool, args, state, unit);
  const offer = { op: "escrow_offer", item: "copper", qty: 1, request_item: "scrap_steel", request_qty: 1, target: "str_00001" };
  expect(call("cargo", { ...offer, target_node_id: "NODE:Trust Alpha]\n[EQA" })).toMatchObject({ targetNodeId: "trust-alpha-eqa" });
  expect(call("listen", { channel: "freq-204" })).toEqual({ tool: "listen", channel: "freq-204" });
  for (const channel of ["x]\nEVENTS:", "a b", ""]) {
    expect(JSON.stringify(call("listen", { channel }))).toContain("channel must be a plain name");
  }
  expect(JSON.stringify(call("transmit", { message: "hello", scope: "regional", channel: "[EQA]" }))).toContain("channel must be a plain name");
});

test("jam needs no target, every other engagement does", () => {
  const { state } = makeKernel();
  const unit = state.agents["unit-01"];
  if (!unit) throw new Error("missing unit");
  expect(translateMcpToolCall("engage", { verb: "jam", radius_km: 5 }, state, unit)).toMatchObject({ tool: "engage", verb: "jam", radiusKm: 5 });
  expect(JSON.stringify(translateMcpToolCall("engage", { verb: "sabotage" }, state, unit))).toContain("target is missing");
});

test("no two neighbouring districts are rich in the same salvage, so whatever one lacks lies next door", () => {
  const city = { elevationM: 60, isLand: true, isLake: false, isRiver: false, urbanShare: 1, aridity: 0.4, geothermal: 0 };
  const richIn = (district: string): string | undefined => {
    const [h3 = ""] = cellToChildren(district, 7);
    const { resources } = buildGroundCell(2427, siteOf(h3), city, 0);
    return (["scrap_steel", "copper", "silicon_waste"] as const).find((m) => (resources[m] ?? 0) >= (m === "scrap_steel" ? 400 : 40));
  };
  for (const at of [{ lat: -1.23, lon: 36.86 }, { lat: 45.46, lon: 9.19 }, { lat: 40.75, lon: -73.95 }, { lat: 35.7, lon: 139.7 }]) {
    const home = cellToParent(cellAt(at), 5);
    expect(districtOf(cellAt(at))).toBe((BigInt(`0x${cellAt(at)}`) >> 30n).toString(16));
    for (const district of gridDisk(home, 3)) for (const next of gridDisk(district, 1)) {
      if (next !== district) expect(richIn(next), `${district} and ${next}`).not.toBe(richIn(district));
    }
  }
});

test("height over the land around comes from the real Earth: hills stand out, a plain does not", async () => {
  const [collserola = 0, plain = 0, sea = 0] = await tiles.relief([{ lat: 41.42, lon: 2.1 }, { lat: 45.1, lon: 10 }, { lat: 0, lon: -140 }]);
  expect(collserola).toBeGreaterThan(50);
  expect(Math.abs(plain)).toBeLessThan(5);
  expect(sea).toBe(0);
});
