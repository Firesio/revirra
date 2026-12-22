import { runDurableObjectAlarm } from "cloudflare:test";
import { expect, test } from "vitest";
import { NEAR_H3, START_MS, alarmOf, bootWorld, makeKernel, post, savedKernel, setClock } from "./world-fixtures.ts";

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
  const { world } = await bootWorld(makeKernel());
  const lifecycle = async (unitId: string) => (await savedKernel(world)).state.agents[unitId]?.lifecycleState;
  await post(world, "/rpc/mcp-node", { sponsor_id: "mars-trust" });
  setClock(START_MS + 11 * 60_000);
  await post(world, "/rpc/mcp-node", { sponsor_id: "ceres-bloc" });
  await runDurableObjectAlarm(world);
  expect(await lifecycle("unit-01")).toBe("SEALED_STANDBY");
  expect(await lifecycle("unit-02")).toBe("ACTIVE");
  expect((await alarmOf(world)) ?? 0).toBeGreaterThan(START_MS + 11 * 60_000);

  await post(world, "/rpc/mcp-call", { sponsor_id: "mars-trust", tool_name: "survey", args: {} });
  expect((await savedKernel(world)).state.agents["unit-01"]).toMatchObject({ uplinkLost: false, lifecycleState: "ACTIVE" });
});

test("unknown enum values are rejected instead of silently substituted", () => {
  const kernel = makeKernel();
  const call = (tool: string, args: Record<string, unknown>) => kernel.executeTool("unit-02", tool, args, undefined, START_MS).result;

  expect(call("cargo", { op: "teleport" })).toContain("[CMD_REJECTED]");
  expect(call("extract", { material: "unobtainium", target_kg: 10 })).toContain("[CMD_REJECTED]");
  expect(call("engage", { verb: "annihilate", target: NEAR_H3 })).toContain("[CMD_REJECTED]");
  expect(call("service", { target: "self", action: "explode" })).toContain("[CMD_REJECTED]");
  expect(kernel.state.agents["unit-02"]?.taskQueue).toHaveLength(0);
});
