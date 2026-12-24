/** The Durable Object over the real baked Earth: landing, saving, waking up and what viewers get. */

import { parseDeployRequest } from "@revirra/contract";
import { evictDurableObject, runDurableObjectAlarm, runInDurableObject } from "cloudflare:test";
import { expect, test, vi } from "vitest";
import { handleGatewayRequest } from "../../server/gateway.ts";
import { isRecord, parseJson } from "../../server/util.ts";
import { SUBTICK_INTERVAL_MS } from "../../server/world/alarm-mux.ts";
import { cellCentre, distanceKm, isGroundCell, regionOf } from "../../server/world/earth-grid.ts";
import { WorldDiffFeed } from "../../server/world/web-world.ts";
import { WorldStore } from "../../server/world/world-store.ts";
import type { WorldDO } from "../../server/world/world-do.ts";
import { HOME_H3, START_MS, alarmOf, bootWorld, command, makeKernel, savedKernel, setClock } from "./world-fixtures.ts";

type Json = Record<string, unknown>;
const REYKJAVIK = { lat: 64.1, lon: -21.7 };
const LIMA = { lat: -12.0, lon: -76.9 };

type World = DurableObjectStub<WorldDO>;
const readJson = async (res: Response): Promise<Json> => {
  const parsed = parseJson(await res.text());
  return isRecord(parsed) ? parsed : {};
};
/** A deploy as it arrives from outside: parsed at the edge, then handed to the world. */
const land = async (world: World, sponsor: string, landing?: Json) => {
  const parsed = parseDeployRequest({ loadout: "SURVEYOR", ...(landing ? { landing } : {}) });
  return parsed.ok ? world.deploy(sponsor, parsed.request) : parsed;
};
const cellOf = async (reply: ReturnType<typeof land>): Promise<string> => {
  const landed = await reply;
  return landed.ok ? landed.h3_index : "";
};
const list = (value: unknown): Json[] => (Array.isArray(value) ? value.filter(isRecord) : []);

test("an untouched Earth publishes a snapshot, takes a landing anywhere and says where it is", async () => {
  const { env, world } = await bootWorld();
  expect(await world.status()).toMatchObject({ mode: "IDLE_SLEEP", units: 0 });
  expect(await env.WORLD_BUCKET.head("snapshots/world.json")).not.toBeNull();

  const landed = await land(world, "north", REYKJAVIK);
  if (!landed.ok) throw new Error(landed.error);
  const h3 = landed.h3_index;
  expect(isGroundCell(h3)).toBe(true);
  expect(distanceKm(cellCentre(h3), REYKJAVIK)).toBeLessThan(20);
  expect(landed.place).toMatch(/Reykjav.k, Northern Europe$/);
  expect(await alarmOf(world)).not.toBeNull();

  const call = await command(world, "north", "survey");
  expect(call.result).not.toContain("CMD_REJECTED");
  expect(JSON.stringify(call.delta)).toContain("Northern Europe");
});

test("a landing without a point comes down within driving range of somebody", async () => {
  const { world } = await bootWorld();
  const first = cellCentre(await cellOf(land(world, "one", LIMA)));
  const second = cellCentre(await cellOf(land(world, "two")));
  const own = cellCentre(await cellOf(land(world, "one")));
  expect(distanceKm(first, second)).toBeLessThan(50);
  expect(Math.min(distanceKm(first, own), distanceKm(second, own))).toBeLessThan(25);
});

test("open sea and nonsense coordinates are refused", async () => {
  const { world } = await bootWorld();
  expect(await land(world, "one", { lat: 0, lon: -140 })).toMatchObject({ ok: false, error: "landing_at_sea" });
  expect(await land(world, "one", { lat: 95, lon: 0 })).toMatchObject({ ok: false, error: "invalid_landing" });
});

test("a lost alarm heals itself and the world sleeps once nobody is linked", async () => {
  const { world } = await bootWorld(makeKernel());
  await world.node("mars-trust");
  await runInDurableObject(world, (_, state) => state.storage.deleteAlarm());
  await world.status();
  expect(await alarmOf(world)).toBe(START_MS + SUBTICK_INTERVAL_MS);
  const sent = await runInDurableObject(world, (_, state) => {
    const [viewer, server] = Object.values(new WebSocketPair());
    if (!viewer || !server) throw new Error("no socket pair");
    const messages: unknown[] = [];
    state.acceptWebSocket(server, ["spectator"]);
    viewer.accept();
    viewer.addEventListener("message", (event) => messages.push(parseJson(String(event.data))));
    return messages;
  });
  setClock(START_MS + 11 * 60_000);
  expect(await runDurableObjectAlarm(world)).toBe(true);
  expect(await alarmOf(world)).toBeNull();
  await vi.waitFor(() => expect(sent).toMatchObject([{ type: "WORLD_DIFF" }]));
  expect(await world.status()).toMatchObject({ mode: "IDLE_SLEEP" });
});

test("viewers get only what changed, and a late one only what it missed", async () => {
  const kernel = makeKernel();
  const feed = new WorldDiffFeed();
  const now = () => kernel.state.clock.subtickCount;
  const step = () => {
    kernel.stepSubtick(START_MS + now() * SUBTICK_INTERVAL_MS);
    return feed.build(kernel.viewer(), START_MS + now() * SUBTICK_INTERVAL_MS);
  };
  expect(step()).toMatchObject({ type: "WORLD_DIFF", unitIds: ["unit-01", "unit-02"] });
  for (let i = 0; i < 3; i += 1) step();
  const quiet = step();
  expect(quiet).not.toHaveProperty("wrecks");
  expect(JSON.stringify(quiet).length).toBeLessThan(2_500);

  const seen = now();
  const unit = kernel.state.agents["unit-01"];
  if (!unit) throw new Error("missing unit");
  expect(feed.catchUp(kernel.viewer(), seen, START_MS)["units"]).toEqual([]);
  unit.chassis.hullPct = 41;
  kernel.stepSubtick(START_MS + 100 * SUBTICK_INTERVAL_MS);
  expect(JSON.stringify(feed.catchUp(kernel.viewer(), seen, START_MS)["units"])).toContain('"hullPct":41');
});

test("the world survives eviction and writes only the rows that changed", async () => {
  const { world } = await bootWorld(makeKernel());
  await command(world, "mars-trust", "survey", { radius: 2 });
  const charted = (await savedKernel(world)).viewer().charted;
  expect(charted.size).toBeGreaterThan(6);

  await evictDurableObject(world);
  const { node, writes } = await runInDurableObject(world, async (instance: WorldDO, state) => {
    const exec = vi.spyOn(state.storage.sql, "exec");
    const briefing = await instance.node("ceres-bloc");
    const inserts = exec.mock.calls.filter(([query]) => query.startsWith("INSERT"));
    return { node: briefing, writes: inserts.map(([query, first]) => `${query.split(" ")[4] ?? ""}:${String(first)}`) };
  });
  expect(node.units).toMatchObject([{ callsign: "OSPREY-02" }]);
  expect(writes.filter((w) => w.startsWith("world_ground") || w.startsWith("world_charted"))).toEqual([]);
});

test("living ground keeps growing after a restart, even with nobody near", async () => {
  const kernel = makeKernel();
  const cell = kernel.state.cells[HOME_H3];
  if (!cell) throw new Error("missing cell");
  Object.assign(cell, { isGreenHex: true, revivalMetrics: { soilHealth: 0.8, biomass: 0.6, airPurity: 0.8 } });
  kernel.state.agents = {};
  const { world } = await bootWorld();
  await runInDurableObject(world, (_, state) => {
    state.storage.sql.exec("DELETE FROM world_meta");
    new WorldStore(state.storage).save({ ...kernel.takeChanges(), ground: [cell] });
  });
  await world.status();
  await world.devAdvance(1);
  const inspect = await world.devInspect();
  expect(inspect["revived_hex_count"]).toBe(1);
});

test("public routes serve the snapshot, one region of charted ground and one chassis", async () => {
  const { world, env } = await bootWorld(makeKernel());
  await command(world, "mars-trust", "survey");
  await world.devAdvance(1);
  const cdn = (path: string) => handleGatewayRequest(new Request(`https://revirra.org/cdn/${path}`), env);

  const snapshot = await cdn("world.json");
  expect(snapshot.headers.get("cache-control")).toContain("max-age=15");
  const picture = await readJson(snapshot);
  expect(list(picture["units"])).toHaveLength(2);
  const region = regionOf(HOME_H3);
  expect(list(picture["regions"])).toMatchObject([{ id: region, units: 2 }]);

  const ground = list((await readJson(await cdn(`ground/${region}.json`)))["ground"]);
  expect(ground.some((c) => c["h3Index"] === HOME_H3)).toBe(true);
  expect(await readJson(await cdn("units/unit-01.json"))).toMatchObject({ unitId: "unit-01" });
  expect((await cdn("structures/none.json")).status).toBe(404);
  // "Nothing here" is cached, and an id that names no region never reaches the world.
  const noUnit = await cdn("units/unit-99.json");
  expect(noUnit.status).toBe(404);
  expect(noUnit.headers.get("cache-control")).toBe("public, max-age=60");
  const noRegion = await cdn("ground/not-a-region.json");
  expect(noRegion.status).toBe(404);
  expect(noRegion.headers.get("cache-control")).toBe("public, max-age=60");
  expect(list((await readJson(await cdn("ground/83194dfffffffff.json")))["ground"])).toHaveLength(0);
  expect((await cdn("../secret.json")).status).toBe(404);
});
