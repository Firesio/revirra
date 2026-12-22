import { expect, test } from "vitest";
import { nextUtcDayMs } from "../src/sector/alarm-mux.ts";
import { SectorKernel } from "../src/sector/kernel-adapter.ts";
import { readKernelSnapshot, saveKernelSnapshot } from "../src/sector/kernel-snapshot.ts";
import { EAST_H3, START_MS, bootSector, makeKernel, post } from "./world-fixtures.ts";

test("sponsors may only signal chassis on their own node", () => {
  const kernel = makeKernel();
  const signal = (unit_id: string) => kernel.signal("directive", "mars-trust", { unit_id, text: "stop", light_delay_min: 0 }, START_MS);

  expect(signal("unit-02")).toMatchObject({ ok: false, error: "unit_not_owned", status: 403 });
  expect(signal("unit-99")).toMatchObject({ ok: false, error: "unit_not_found", status: 404 });
  expect(kernel.state.agents["unit-02"]?.directives).toHaveLength(0);
  expect(signal("unit-01")).toMatchObject({ ok: true });
  expect(kernel.state.agents["unit-01"]?.directives).toHaveLength(1);
});

test("a silent node seals after the grace window and the next MCP command wakes it", async () => {
  const kernel = makeKernel();
  const { clock, doState, sector } = bootSector(kernel);
  clock.ms += 11 * 60_000;
  await post(sector, "/rpc/mcp-node", { sponsor_id: "ceres-bloc" });
  await sector.alarm();
  expect(kernel.state.agents["unit-01"]?.lifecycleState).toBe("SEALED_STANDBY");
  expect(kernel.state.agents["unit-02"]?.lifecycleState).toBe("ACTIVE");
  expect(doState.alarmMs ?? 0).toBeGreaterThan(clock.ms);

  await post(sector, "/rpc/mcp-call", { sponsor_id: "mars-trust", tool_name: "survey", args: {} });
  expect(kernel.state.agents["unit-01"]?.uplinkLost).toBe(false);
  expect(kernel.state.agents["unit-01"]?.lifecycleState).toBe("ACTIVE");
});

test("daily uplink quota and BLACKOUT reset on the first step of a new UTC day", async () => {
  const kernel = makeKernel();
  const { clock, sector } = bootSector(kernel);
  await sector.alarm();
  const agent = kernel.state.agents["unit-01"];
  if (!agent) throw new Error("missing unit");
  agent.uplinkQuota.turnsUsedToday = agent.uplinkQuota.dailyTurnsCap;
  agent.lifecycleState = "BLACKOUT";

  clock.ms = nextUtcDayMs(clock.ms) + 1;
  await sector.alarm();
  expect(kernel.state.agents["unit-01"]?.uplinkQuota.turnsUsedToday).toBe(0);
  expect(kernel.state.agents["unit-01"]?.lifecycleState).not.toBe("BLACKOUT");
});

test("unknown enum values are rejected instead of silently substituted", () => {
  const kernel = makeKernel();
  const call = (tool: string, args: Record<string, unknown>) => kernel.executeTool("unit-02", tool, args, undefined, START_MS).result;

  expect(call("cargo", { op: "teleport" })).toContain("[CMD_REJECTED]");
  expect(call("extract", { material: "unobtainium", target_kg: 10 })).toContain("[CMD_REJECTED]");
  expect(call("engage", { verb: "annihilate", target: EAST_H3 })).toContain("[CMD_REJECTED]");
  expect(call("service", { target: "self", action: "explode" })).toContain("[CMD_REJECTED]");
  expect(kernel.state.agents["unit-02"]?.taskQueue).toHaveLength(0);
});

test("each highlight leaves the kernel exactly once", () => {
  const kernel = makeKernel();
  kernel.executeTool("unit-02", "transmit", { message: "Cistern sighted east.", scope: "local" }, undefined, START_MS);
  const seen = kernel.triggerWorldEvent({ kind: "orbital_debris_reentry" }, START_MS)?.highlights.map((h) => h.highlight_id) ?? [];
  for (let i = 1; i <= 5; i += 1) seen.push(...kernel.stepSubtick(START_MS + i * 15_000).highlights.map((h) => h.highlight_id));
  expect(seen.length).toBeGreaterThan(0);
  expect(new Set(seen).size).toBe(seen.length);
});

test("the world snapshot is split into rows, rewritten only when changed, and survives eviction", async () => {
  const kernel = makeKernel();
  const { doState, sector } = bootSector(kernel);
  await post(sector, "/rpc/mcp-call", { sponsor_id: "ceres-bloc", tool_name: "nvram_log", args: { op: "append", content: "cistern east" } });
  const rows = doState.storage.sql.exec("SELECT key FROM sector_meta WHERE key LIKE 'kernel_%'").toArray();
  expect(rows.map((r) => r["key"])).toEqual(expect.arrayContaining(["kernel_snapshot_json", "kernel_cells:0"]));

  const saved = readKernelSnapshot(doState.storage);
  const restored = saved ? SectorKernel.fromSnapshot(saved) : null;
  expect(Object.keys(restored?.state.cells ?? {})).toEqual(Object.keys(kernel.state.cells));

  const writes: string[] = [];
  const exec = doState.storage.sql.exec;
  doState.storage.sql.exec = (query, ...bindings) => {
    if (query.startsWith("INSERT OR REPLACE INTO sector_meta")) writes.push(String(bindings[0]));
    return exec(query, ...bindings);
  };
  saveKernelSnapshot(doState.storage, kernel.snapshotEnvelope());
  expect(writes).not.toContain("kernel_cells:0");
});
