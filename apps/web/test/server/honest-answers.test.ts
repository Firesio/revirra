/** What the console says back: bad arguments are named, good ones are never bent into something else. */

import { expect, test } from "vitest";
import { findArgumentFault } from "../../server/mcp/check-arguments.ts";
import { MCP_TOOLS } from "../../server/mcp/catalog-tools.ts";
import { describeLanding } from "../../server/world/landing-site.ts";
import { cellCentre, cellsWithin } from "../../server/world/earth-grid.ts";
import { buildHighlights } from "../../server/world/web-highlights.ts";
import { dayNumber, epochLabel } from "../../server/world/viewer-text.ts";
import type { WorldKernel } from "../../server/world/world-kernel.ts";
import { FAR_H3, HOME_H3, RING2_H3, START_MS, bootWorld, deploy, emptyKernel, makeKernel, post } from "./world-fixtures.ts";

const run = (kernel: WorldKernel, tool: string, args: Record<string, unknown> = {}) => kernel.executeTool("unit-01", tool, args, undefined, START_MS);

function fault(tool: string, args: Record<string, unknown>): string | null {
  const schema = MCP_TOOLS.find((t) => t.name === tool)?.inputSchema;
  if (!schema) throw new Error(`no tool ${tool}`);
  return findArgumentFault(args, schema);
}

test("arguments are held to the published schema and the fault is named", () => {
  expect(fault("extract", { material: "copper", target_kg: 20, unit_id: "unit-01", diag_note: "why" })).toBeNull();
  expect(fault("extract", { material: "copper" })).toBe("target_kg is missing");
  expect(fault("extract", { material: "copper", target_kg: -5 })).toBe("target_kg must be more than 0");
  expect(fault("extract", { material: "copper", target_kg: "20" })).toBe("target_kg must be a number");
  expect(fault("extract", { material: "copper", target_kg: 5, mode: "fast" })).toBe("mode must be one of selective, strip");
  expect(fault("extract", { material: "copper", target_kg: 5, amount: 1 })).toContain("there is no amount. Known: material, target_kg, mode");
  expect(fault("transmit", { message: " ", scope: "local" })).toBe("message is empty");
  expect(fault("transmit", { message: "x".repeat(281), scope: "local" })).toBe("message has 281 characters, at most 280 fit");
  expect(fault("transmit", { message: "x", scope: "local", share_h3: [1] })).toBe("share_h3[0] must be text");
  expect(fault("configure", { structure: "str_1", settings: { throttle: 140 } })).toBe("settings.throttle must be at most 100");
  expect(fault("survey", { radius: 1.5 })).toBe("radius must be a whole number");
});

test("unknown names are refused with the ones that exist", () => {
  const kernel = makeKernel();
  expect(run(kernel, "extract", { material: "gold", target_kg: 5 }).result).toContain("Materials: scrap_steel, copper");
  expect(run(kernel, "build", { template: "castle" }).result).toContain("Structures: solar_pad");
  expect(run(kernel, "service", { target: "self", action: "retrofit" }).result).toContain("one of aux_battery");
  expect(run(kernel, "cargo", { op: "drop" }).result).toContain("say which material");
  expect(run(kernel, "standing_order", { op: "set", id: "1", condition: "battery_pct < 20", actions: ["navigate(870000000000000)"] }).result).toContain("is not an H3");
});

test("a chassis answers to its callsign, and a wrong name gets the list of one's own", async () => {
  const { world } = await bootWorld(makeKernel());
  const call = (unit_id: string) => post(world, "/rpc/mcp-call", { sponsor_id: "mars-trust", unit_id, tool_name: "survey", args: {} });
  const callsign = makeKernel().state.agents["unit-01"]?.callsign ?? "";
  expect(await call(callsign.toLowerCase())).toMatchObject({ ok: true, unit_id: "unit-01" });
  expect((await call("unit-77"))["result"]).toContain(`Yours: unit-01 (${callsign})`);
});

test("a scan lists every cell once and the chart is not repeated under it", () => {
  const kernel = makeKernel();
  kernel.readTelemetry("unit-01");
  const { result, delta } = run(kernel, "survey");
  const loaded = cellsWithin(HOME_H3, 1).filter((h3) => kernel.state.cells[h3]);
  for (const h3 of loaded) expect(result).toContain(`- h3:${h3} `);
  expect(result).toContain(" here ");
  expect(delta.telemetry).not.toContain("SURVEYED_CELLS");
});

test("in flight there is no ground to read, and a stranger's landing wakes nobody", () => {
  const kernel = makeKernel();
  kernel.readTelemetry("unit-01");
  const unit = kernel.state.agents["unit-01"];
  if (!unit) throw new Error("missing unit");
  unit.pendingEvents = [{ eventId: "e", epochMin: 0, type: "POD_LANDED", agentId: "unit-09", summary: "Descent trail" }];
  expect(kernel.hasUnread("unit-01")).toBe(false);
  kernel.briefing("unit-01");
  unit.lifecycleState = "IN_TRANSIT";
  unit.transit = { fromH3: HOME_H3, toH3: FAR_H3, launchedAtEpochMin: 0, landsAtEpochMin: 40 };
  const { telemetry } = kernel.readTelemetry("unit-01");
  expect(telemetry).toContain("in flight");
  for (const label of ["POSITION", "SENSORS", "WEATHER", "LOCAL_DEPOSITS", "local solar"]) expect(telemetry).not.toContain(label);
});

test("a landing says how far off it was and who is near", () => {
  const { state } = makeKernel();
  const text = describeLanding(state, "unit-01", { landing: cellCentre(HOME_H3) });
  expect(text).toMatch(/^0\.0 km from the point you gave; nearest chassis: [A-Z0-9-]+, \d+\.\d km/);
});

test("days turn at midnight and a repeated story is told once", () => {
  expect([dayNumber(0), dayNumber(959), dayNumber(960)]).toEqual([1, 1, 2]);
  expect(epochLabel(960)).toBe("Day 2 · 00:00");
  const { state } = makeKernel();
  const smoke = (n: number) => ({ eventId: `p${String(n)}`, epochMin: n, score: 68, category: "ecological_dilemma" as const, summary: `Acidic exhaust plume from str_${String(n)} drifted downwind`, agentIds: [] });
  state.recentHighlights = [smoke(1), smoke(2), smoke(3)];
  expect(buildHighlights(state, { thoughts: [], transmissions: [], commandOutcomes: [] })).toMatchObject([{ id: "p3", summary: "It has happened 3 times lately." }]);
});

test("telemetry points at the uncharted neighbour cells with a bearing", () => {
  const kernel = emptyKernel();
  const unitId = deploy(kernel, "op", { loadout: "SURVEYOR" }, RING2_H3);
  expect(kernel.readTelemetry(unitId).telemetry).toMatch(/UNCHARTED: h3:87[0-9a-f]{13} \([NESW]{1,3}\)/);
});
