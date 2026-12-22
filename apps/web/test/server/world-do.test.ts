/** The Durable Object over the real baked Earth: landing, saving, waking up and what viewers get. */

import { expect, test } from "vitest";
import { handleGatewayRequest } from "../src/gateway.ts";
import { isRecord, parseJson, readString } from "../src/util.ts";
import { SUBTICK_INTERVAL_MS } from "../src/world/alarm-mux.ts";
import { cellCentre, distanceKm, isGroundCell, regionOf } from "../src/world/earth-grid.ts";
import { WorldDiffFeed } from "../src/world/web-world.ts";
import type { WorldDO } from "../src/world/world-do.ts";
import { FakeHibernatableWebSocket } from "./fakes.ts";
import { HOME_H3, START_MS, bootWorld, makeKernel, post, savedKernel } from "./world-fixtures.ts";

type Json = Record<string, unknown>;
const REYKJAVIK = { lat: 64.1, lon: -21.7 };
const LIMA = { lat: -12.0, lon: -76.9 };

const get = (world: WorldDO, path: string) => world.fetch(new Request(`https://world.internal${path}`));
const readJson = async (res: Response): Promise<Json> => {
  const parsed = parseJson(await res.text());
  return isRecord(parsed) ? parsed : {};
};
const status = async (world: WorldDO) => readJson(await get(world, "/status"));
const land = (world: WorldDO, sponsor: string, landing?: Json) =>
  post(world, "/rpc/sponsor", { kind: "deploy", sponsor_id: sponsor, payload: { loadout: "SURVEYOR", ...(landing ? { landing } : {}) } });
const list = (value: unknown): Json[] => (Array.isArray(value) ? value.filter(isRecord) : []);

test("an untouched Earth publishes a snapshot, takes a landing anywhere and says where it is", async () => {
  const { world, r2, doState } = bootWorld();
  expect(await status(world)).toMatchObject({ mode: "IDLE_SLEEP", units: 0 });
  expect(r2.objects.has("snapshots/world.json")).toBe(true);

  const landed = await land(world, "north", REYKJAVIK);
  const h3 = readString(landed, "h3_index") ?? "";
  expect(isGroundCell(h3)).toBe(true);
  expect(distanceKm(cellCentre(h3), REYKJAVIK)).toBeLessThan(20);
  expect(readString(landed, "place")).toMatch(/Reykjav.k, Northern Europe$/);
  expect(doState.alarmMs).not.toBeNull();

  const call = await post(world, "/rpc/mcp-call", { sponsor_id: "north", tool_name: "survey", args: {} });
  expect(String(call["result"])).not.toContain("CMD_REJECTED");
  expect(JSON.stringify(call["delta"])).toContain("Northern Europe");
});

test("a landing without a point comes down within driving range of somebody", async () => {
  const { world } = bootWorld();
  const first = cellCentre(readString(await land(world, "one", LIMA), "h3_index") ?? "");
  const second = cellCentre(readString(await land(world, "two"), "h3_index") ?? "");
  const own = cellCentre(readString(await land(world, "one"), "h3_index") ?? "");
  expect(distanceKm(first, second)).toBeLessThan(50);
  expect(Math.min(distanceKm(first, own), distanceKm(second, own))).toBeLessThan(25);
});

test("open sea and nonsense coordinates are refused", async () => {
  const { world } = bootWorld();
  expect(await land(world, "one", { lat: 0, lon: -140 })).toMatchObject({ ok: false, error: "landing_at_sea" });
  expect(await land(world, "one", { lat: 95, lon: 0 })).toMatchObject({ ok: false, error: "invalid_landing" });
});

test("a lost alarm heals itself and the world sleeps once nobody is linked", async () => {
  const { world, clock, doState } = bootWorld(makeKernel());
  await post(world, "/rpc/mcp-node", { sponsor_id: "mars-trust" });
  doState.alarmMs = null;
  await status(world);
  expect(doState.alarmMs).toBe(START_MS + SUBTICK_INTERVAL_MS);
  const viewer = new FakeHibernatableWebSocket();
  doState.acceptWebSocket(viewer, ["spectator"]);
  clock.ms += 11 * 60_000;
  await world.alarm();
  expect(doState.alarmMs).toBeNull();
  expect(viewer.sent.map(parseJson)).toMatchObject([{ type: "WORLD_DIFF" }]);
  expect(await status(world)).toMatchObject({ mode: "IDLE_SLEEP" });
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
  const { world, boot, doState } = bootWorld(makeKernel());
  await post(world, "/rpc/mcp-call", { sponsor_id: "mars-trust", tool_name: "survey", args: { radius: 2 } });
  const charted = savedKernel(doState).viewer().charted;
  expect(charted.size).toBeGreaterThan(6);

  const revived = boot();
  const writes: string[] = [];
  const exec = doState.storage.sql.exec;
  doState.storage.sql.exec = (query, ...bindings) => {
    if (query.startsWith("INSERT")) writes.push(`${query.split(" ")[4] ?? ""}:${String(bindings[0])}`);
    return exec(query, ...bindings);
  };
  const node = await post(revived, "/rpc/mcp-node", { sponsor_id: "ceres-bloc" });
  expect(node["units"]).toMatchObject([{ callsign: "OSPREY-02" }]);
  expect(writes.filter((w) => w.startsWith("world_ground") || w.startsWith("world_charted"))).toEqual([]);
});

test("living ground keeps growing after a restart, even with nobody near", async () => {
  const kernel = makeKernel();
  const cell = kernel.state.cells[HOME_H3];
  if (!cell) throw new Error("missing cell");
  Object.assign(cell, { isGreenHex: true, revivalMetrics: { soilHealth: 0.8, biomass: 0.6, airPurity: 0.8 } });
  kernel.state.agents = {};
  const { world, doState } = bootWorld();
  doState.db.exec("DELETE FROM world_meta");
  const { WorldStore } = await import("../src/world/world-store.ts");
  new WorldStore(doState.storage).save({ ...kernel.takeChanges(), ground: [cell] });
  await status(world);
  await post(world, "/rpc/dev-advance", { count: 1 });
  const inspect = await readJson(await get(world, "/rpc/dev-inspect"));
  expect(inspect["revived_hex_count"]).toBe(1);
});

test("public routes serve the snapshot, one region of charted ground and one chassis", async () => {
  const { world, env } = bootWorld(makeKernel());
  await post(world, "/rpc/mcp-call", { sponsor_id: "mars-trust", tool_name: "survey", args: {} });
  await post(world, "/rpc/dev-advance", { count: 1 });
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
  expect((await cdn("units/unit-99.json")).status).toBe(404);
  expect((await cdn("../secret.json")).status).toBe(404);
});
