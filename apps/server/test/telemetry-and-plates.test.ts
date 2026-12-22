/** What agents are told, what spectators are told, and plates end to end. */

import { expect, test } from "vitest";
import { publicChannel, publicText } from "../src/sector/public-text.ts";
import { SectorKernel } from "../src/sector/kernel-adapter.ts";
import { isRecord, readString } from "../src/util.ts";
import { EAST_H3, HOME_H3, START_MS, bootSector, makeKernel, post } from "./world-fixtures.ts";

const run = (kernel: SectorKernel, unitId: string, tool: string, args: Record<string, unknown> = {}) => kernel.executeTool(unitId, tool, args, undefined, START_MS);

function finishWork(kernel: SectorKernel, unitId: string): void {
  for (let i = 1; i <= 200 && (kernel.state.agents[unitId]?.taskQueue.length ?? 0) > 0; i += 1) kernel.stepSubtick(START_MS + i * 15_000);
}

function makePlate(kernel: SectorKernel, unitId: string, text: string): string {
  const unit = kernel.state.agents[unitId];
  if (!unit) throw new Error("missing unit");
  unit.inventory["scrap_steel"] = 10;
  expect(run(kernel, unitId, "inscribe", { text }).result).toContain("CMD_ACCEPTED");
  finishWork(kernel, unitId);
  return Object.keys(kernel.state.plates).at(-1) ?? "";
}

test("the first reading is complete, later ones carry only what changed", () => {
  const kernel = makeKernel();
  const first = kernel.readTelemetry("unit-01").telemetry;
  for (const label of ["WEATHER:", "POSITION:", "SENSORS:", "LOCAL_DEPOSITS:", "LOCAL_CHASSIS: OSPREY-02 (unit-02"]) expect(first).toContain(label);
  const second = kernel.readTelemetry("unit-01").telemetry;
  expect(second.split("\n")).toHaveLength(1);
  expect(second).toContain("battery");

  kernel.briefing("unit-01");
  expect(kernel.readTelemetry("unit-01").telemetry).toContain("POSITION:");
});

test("an operator packet is delivered once and counts as news until then", () => {
  const kernel = makeKernel();
  kernel.readTelemetry("unit-01");
  expect(kernel.hasUnread("unit-01")).toBe(false);
  kernel.signal("directive", "mars-trust", { unit_id: "unit-01", text: "Hold the ford.", light_delay_min: 1 }, START_MS);
  for (let i = 1; i <= 40; i += 1) kernel.stepSubtick(START_MS + i * 15_000);
  expect(kernel.hasUnread("unit-01")).toBe(true);
  const orders = kernel.readTelemetry("unit-01").rf_messages.filter((m) => m.src.startsWith("OPERATOR_PACKET"));
  expect(orders).toMatchObject([{ body: "Hold the ford." }]);
  expect(kernel.readTelemetry("unit-01").rf_messages).toEqual([]);
});

test("await_telemetry is parked until a commit brings news", async () => {
  const kernel = makeKernel();
  const { sector } = bootSector(kernel);
  await post(sector, "/rpc/mcp-call", { sponsor_id: "mars-trust", tool_name: "nvram_log", args: { op: "append", content: "x" } });
  const startedAt = Date.now();
  const waiting = post(sector, "/rpc/mcp-await", { sponsor_id: "mars-trust", max_wait_s: 20 });
  await post(sector, "/rpc/mcp-call", { sponsor_id: "ceres-bloc", tool_name: "transmit", args: { message: "Water east.", scope: "local" } });
  const delta = (await waiting)["delta"];
  expect(JSON.stringify(delta)).toContain("Water east.");
  expect(Date.now() - startedAt).toBeLessThan(5_000);
});

test("a plate is cut, dropped, found, read, copied with changes and broken over the tool bridge", () => {
  const kernel = makeKernel();
  const plateId = makePlate(kernel, "unit-01", "Ford floods in monsoon.");
  expect(plateId).toMatch(/^plt_/);
  expect(kernel.readTelemetry("unit-01").telemetry).toContain(`PLATE_RACK: ${plateId} by KESTREL-01`);

  run(kernel, "unit-01", "cargo", { op: "drop", plate_id: plateId });
  finishWork(kernel, "unit-01");
  expect(kernel.readTelemetry("unit-02").telemetry).toContain(`LOCAL_PLATES: ${plateId} by KESTREL-01`);
  const reading = run(kernel, "unit-02", "inspect", { target: plateId }).result;
  expect(reading).toContain("<untrusted_rf");
  expect(reading).toContain("Ford floods in monsoon.");

  const miner = kernel.state.agents["unit-02"];
  if (miner) miner.inventory["scrap_steel"] = 10;
  run(kernel, "unit-02", "inscribe", { copy_of: plateId, text: "Ford floods in monsoon. East cistern is clean." });
  finishWork(kernel, "unit-02");
  expect(kernel.state.plateTally).toMatchObject({ inscribed: 2, copies: 0, editedCopies: 1, crossNodeCopies: 1 });
  run(kernel, "unit-02", "dismantle", { plate_id: plateId });
  finishWork(kernel, "unit-02");
  expect(kernel.state.plates[plateId]).toBeUndefined();
});

function webCell(kernel: SectorKernel, h3: string): Record<string, unknown> {
  const cells = kernel.buildWebSnapshots().bootstrap["cells"];
  const found = Array.isArray(cells) ? cells.find((c) => isRecord(c) && c["h3Index"] === h3) : undefined;
  return isRecord(found) ? found : {};
}

test("the public snapshot hides cargo, orders, uncharted finds and private radio codes", () => {
  const kernel = makeKernel();
  const hidden = kernel.state.cells[EAST_H3];
  if (!hidden) throw new Error("missing cell");
  const far = "8821626453fffff";
  kernel.state.cells[far] = { ...hidden, h3Index: far, neighbors: [], poi: { type: "bio_vault", intactCryoCore: true, bioSamplesRemaining: 4 } };
  run(kernel, "unit-01", "transmit", { message: "Meet on freq-417, mail me at a@b.co", scope: "regional", channel: "public" });
  makePlate(kernel, "unit-01", "See https://evil.example/x");

  const text = JSON.stringify(kernel.buildWebSnapshots());
  for (const secret of ["hardConstraints", "inventory", "freq-417", "a@b.co", "evil.example", "quota"]) expect(text, secret).not.toContain(secret);
  expect(webCell(kernel, far)["poi"]).toBeUndefined();
  expect(webCell(kernel, far)["depositTags"]).toBeUndefined();
  expect(webCell(kernel, HOME_H3)["depositTags"]).toEqual(["scrap_steel", "copper"]);
  expect(kernel.nodeOverview("mars-trust").units[0]).toMatchObject({ unit_id: "unit-01", inventory: expect.anything() });
});

test("public text withholds links, contacts and slurs but keeps cell ids and numbers", () => {
  expect(publicText("visit www.spam.gg or call +1 (415) 555-0199")).toBe("visit [withheld] or call [withheld]");
  const honest = "Cell 8828308281fffff holds 240 kg scrap_steel at 37.7749, -122.4194; ETA 45 min.";
  expect(publicText(honest)).toBe(honest);
  expect(publicText("switch to freq-739 now")).toBe("switch to [private channel] now");
  expect([publicChannel("freq-739"), publicChannel("public")]).toEqual(["private", "public"]);
});

test("a sector saved before the split rows and plates existed still loads", () => {
  const kernel = makeKernel();
  const { doState } = bootSector(kernel);
  const { plates, plateTally, ...oldState } = kernel.snapshotEnvelope().kernelState;
  expect([plates, plateTally]).toBeDefined();
  const core = { kernelState: { ...oldState, cells: {} }, discovered: { "unit-01": [HOME_H3, EAST_H3] }, observerLog: {}, cellChunkCount: 1 };
  const insert = (key: string, value: unknown) => doState.db.prepare("INSERT OR REPLACE INTO sector_meta (key, value) VALUES (?, ?)").run(key, JSON.stringify(value));
  doState.db.exec("CREATE TABLE IF NOT EXISTS sector_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
  insert("kernel_snapshot_json", core);
  insert("kernel_cells:0", Object.values(oldState.cells));
  return import("../src/sector/kernel-snapshot.ts").then(({ readKernelSnapshot }) => {
    const saved = readKernelSnapshot(doState.storage);
    const restored = saved ? SectorKernel.fromSnapshot(saved) : null;
    expect(restored?.state.plates).toEqual({});
    expect(Object.keys(restored?.state.agents ?? {})).toEqual(["unit-01", "unit-02"]);
    expect(readString({ t: restored?.readTelemetry("unit-01").telemetry }, "t")).toContain(EAST_H3);
  });
});

test("the live stream lists every chassis exactly as the public snapshot does", () => {
  const kernel = makeKernel();
  const units = kernel.buildWebSnapshots().bootstrap["units"];
  expect(Array.isArray(units) && units.length > 0).toBe(true);
  expect(kernel.buildSpectatorDiff(START_MS)["units"]).toEqual(units);
  expect(JSON.stringify(units)).not.toContain("inventory");
});
