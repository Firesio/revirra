/** The methods the Worker calls on `WorldDO`: typed values in, plain data out. */

import { expect, test } from "vitest";
import { regionOf } from "../../server/world/earth-grid.ts";
import { HOME_H3, bootWorld, command, makeKernel } from "./world-fixtures.ts";

test("public detail is data, and an unknown chassis is nothing", async () => {
  const { world } = await bootWorld(makeKernel());
  await command(world, "mars-trust", "survey");
  const region = regionOf(HOME_H3);
  const read = await world.groundRegion(region);
  expect(read.region).toBe(region);
  expect(read.ground.map((c) => c.h3Index)).toContain(HOME_H3);
  expect(await world.unitDetail("unit-01")).toMatchObject({ unitId: "unit-01" });
  expect(await world.unitDetail("unit-99")).toBeNull();
});

test("orders are answered with what happened or why not", async () => {
  const { world } = await bootWorld(makeKernel());
  expect(await world.signal("directive", "mars-trust", { unit_id: "unit-02", text: "stop" })).toMatchObject({ ok: false, error: "unit_not_owned", status: 403 });
  expect(await world.signal("ping", "mars-trust", { unit_id: "unit-01" })).toMatchObject({ ok: true, unit_id: "unit-01", h3_index: HOME_H3 });
  expect(await world.sponsorNode("ceres-bloc")).toMatchObject({ node_id: "ceres-bloc", units: [{ unit_id: "unit-02" }] });
  expect(await command(world, "nobody", "survey")).toMatchObject({ ok: false, unitId: undefined });
});

test("world controls report what they refuse", async () => {
  const { world } = await bootWorld(makeKernel());
  expect(await world.devPacing("warp")).toEqual({ ok: false, error: "invalid_pacing_mode" });
  expect(await world.devPacing("fast")).toMatchObject({ ok: true, pacing: "fast" });
  expect(await world.devEvent({ kind: "acid_monsoon", lat: 1, lon: 2 })).toMatchObject({ ok: true });
});
