import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { HexCell } from "@revirra/kernel";
import { expect, test } from "vitest";
import { handleGatewayRequest } from "../src/gateway.ts";
import { RealSectorKernelAdapter } from "../src/sector/real-kernel-adapter.ts";
import { SectorDO } from "../src/sector/sector-do.ts";
import { isRecord } from "../src/util.ts";
import { FakeDoState, createFakeEnv } from "./fakes.ts";

const MIGRATION_SQL = readFileSync(
  path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../migrations/0001_initial.sql"),
  "utf8",
);

function makeGridCells(): HexCell[] {
  const ids = ["h0", "h1", "h2", "h3", "h4", "h5", "h6", "h7", "h8"];
  return ids.map((h3Index, i) => {
    const neighbors = [ids[i - 1], ids[i + 1], ids[i - 3], ids[i + 3]].filter((x): x is string => Boolean(x));
    return {
      h3Index,
      lat: 37.7 + Math.floor(i / 3) * 0.02,
      lon: -122.4 + (i % 3) * 0.02,
      elevationM: 25,
      biome: "sulfate_hardpan",
      isWater: false,
      fordableRuin: false,
      fordFloodedUntilEpochMin: 0,
      neighbors,
      sunlightIndex: 0.9,
      windIndex: 0.7,
      geothermalIndex: 0.1,
      waterAvailability: 0.2,
      urbanRuinDensity: 0.5,
      poi: null,
      resources: { scrap_steel: 240, copper: 60 },
      groundItems: {},
      revivalMetrics: { soilHealth: 0.1, biomass: 0.05, airPurity: 0.4 },
      tailingsLoad: 0,
      busBufferKwh: 0,
      occupiedByUnitId: null,
      isGreenHex: false,
      discoveredBy: null,
      discoveredAtEpochMin: null,
    };
  });
}

function setupSandboxEnv(publicOrigin: string) {
  const doState = new FakeDoState();
  const { env, d1 } = createFakeEnv({ PUBLIC_ORIGIN: publicOrigin });
  d1.execSchema(MIGRATION_SQL);
  const adapter = new RealSectorKernelAdapter({
    sectorId: "s01-sf-bay",
    seed: 2427,
    cells: makeGridCells(),
    landingCorridorH3: "h0",
    units: [{ unitId: "unit-01", callsign: "SEED-01", loadout: "SURVEYOR", hostingMode: "mcp", h3Index: "h0", sponsorTag: "op-1" }],
  });
  const sector = new SectorDO(doState, env, adapter, () => 1_700_000_000_000);
  env.SECTOR_DO = { getByName: () => ({ fetch: (req) => sector.fetch(req) }) };
  return { env, sector, adapter };
}

test("dev sandbox endpoints and X-Dev-Sponsor impersonation are strictly disabled outside localhost", async () => {
  const { env, sector, adapter } = setupSandboxEnv("https://revirra.org");
  await sector.initialize("s01-sf-bay", adapter.initialSectorUnits());

  const sbRes = await handleGatewayRequest(
    new Request("https://revirra.org/api/dev/sector/sandbox", { method: "POST", body: JSON.stringify({ players: 3, agents_per_player: 2 }) }),
    env,
  );
  expect(sbRes.status).toBe(404);

  const spawnRes = await handleGatewayRequest(
    new Request("https://revirra.org/api/dev/sector/sandbox/spawn", { method: "POST", body: JSON.stringify({ sponsor_id: "mars-trust" }) }),
    env,
  );
  expect(spawnRes.status).toBe(404);

  const spoofRes = await handleGatewayRequest(
    new Request("https://revirra.org/api/sponsor/deploy", {
      method: "POST",
      headers: { "content-type": "application/json", "x-dev-sponsor": "mars-trust" },
      body: JSON.stringify({ loadout: "SURVEYOR" }),
    }),
    env,
  );
  expect(spoofRes.status).toBe(401);
});

function assertSandboxPlayers(body: unknown): void {
  expect(isRecord(body)).toBe(true);
  if (!isRecord(body)) return;
  const players = Array.isArray(body["players"]) ? body["players"] : [];
  const units = Array.isArray(body["units"]) ? body["units"] : [];
  expect(players.length).toBe(3);
  expect(units.length).toBe(6);
}

function postJson(url: string, body: Record<string, unknown>, extraHeaders?: Record<string, string>): Request {
  return new Request(url, { method: "POST", headers: { "content-type": "application/json", ...extraHeaders }, body: JSON.stringify(body) });
}

test("localhost sandbox resets to 3 players x 2 house agents and spawns extra agents up to the 4-unit cap", async () => {
  const { env, sector, adapter } = setupSandboxEnv("http://localhost:8787");
  await sector.initialize("s01-sf-bay", adapter.initialSectorUnits());

  const sbRes = await handleGatewayRequest(postJson("http://localhost:8787/api/dev/sector/sandbox", { players: 3, agents_per_player: 2, hosting_mode: "house" }), env);
  expect(sbRes.status).toBe(200);
  assertSandboxPlayers(await sbRes.json());

  const spawn1 = await handleGatewayRequest(postJson("http://localhost:8787/api/dev/sector/sandbox/spawn", { sponsor_id: "mars-trust", loadout: "HAULER", hosting_mode: "mcp" }), env);
  expect(spawn1.status).toBe(200);

  const spawn2 = await handleGatewayRequest(postJson("http://localhost:8787/api/sponsor/deploy", { loadout: "BUILDER" }, { "x-dev-sponsor": "mars-trust" }), env);
  expect(spawn2.status).toBe(200);

  const spawn5 = await handleGatewayRequest(postJson("http://localhost:8787/api/sponsor/deploy", { loadout: "EXTRACTOR" }, { "x-dev-sponsor": "mars-trust" }), env);
  expect(spawn5.status).toBe(409);
});

function setupPacingEnv(publicOrigin: string, nowFn: () => number) {
  const doState = new FakeDoState();
  const { env, d1 } = createFakeEnv({ PUBLIC_ORIGIN: publicOrigin });
  d1.execSchema(MIGRATION_SQL);
  const adapter = new RealSectorKernelAdapter({
    sectorId: "s01-sf-bay",
    seed: 2427,
    cells: makeGridCells(),
    landingCorridorH3: "h0",
    units: [{ unitId: "unit-01", callsign: "SEED-01", loadout: "SURVEYOR", hostingMode: "mcp", h3Index: "h0", sponsorTag: "op-1", nodeId: "mars-trust" }],
  });
  const sector = new SectorDO(doState, env, adapter, nowFn);
  env.SECTOR_DO = { getByName: () => ({ fetch: (req) => sector.fetch(req) }) };
  return { env, doState, sector, adapter };
}

test("POST /api/dev/sector/pacing returns 404 outside localhost", async () => {
  const { env, sector, adapter } = setupPacingEnv("https://revirra.org", () => 1_700_000_000_000);
  await sector.initialize("s01-sf-bay", adapter.initialSectorUnits());
  const res = await handleGatewayRequest(postJson("https://revirra.org/api/dev/sector/pacing", { mode: "fast" }), env);
  expect(res.status).toBe(404);
});

async function assertModeStep(
  ctx: { env: ReturnType<typeof setupPacingEnv>["env"]; doState: FakeDoState; sector: SectorDO; adapter: RealSectorKernelAdapter },
  mode: "live" | "fast" | "realtime",
  expectedAlarmMs: number,
  expectedMinDelta: number,
  clock: number,
): Promise<void> {
  const res = await handleGatewayRequest(postJson("http://localhost:8787/api/dev/sector/pacing", { mode }), ctx.env);
  expect(res.status).toBe(200);
  expect(ctx.doState.alarmMs).toBe(clock + expectedAlarmMs);
  const before = ctx.adapter.state.clock.epochMin;
  await ctx.sector.alarm();
  expect(ctx.adapter.state.clock.epochMin - before).toBe(expectedMinDelta);
}

test("dev pacing switches live/fast/realtime alarms, world speed, snapshot restore, and inspect", async () => {
  const clock = 1_700_000_000_000;
  const ctx = setupPacingEnv("http://localhost:8787", () => clock);
  await ctx.sector.initialize("s01-sf-bay", ctx.adapter.initialSectorUnits());

  await assertModeStep(ctx, "live", 15_000, 3, clock);
  await assertModeStep(ctx, "fast", 2_000, 15, clock);
  await assertModeStep(ctx, "realtime", 1_000, 30, clock);

  const restored = RealSectorKernelAdapter.fromSnapshot(ctx.adapter.exportSnapshot());
  expect(restored?.getDevPacing()).toBe("realtime");
  expect(restored?.getAlarmIntervalMs()).toBe(1_000);

  const inspectRes = await handleGatewayRequest(new Request("http://localhost:8787/api/dev/sector/inspect"), ctx.env);
  expect(inspectRes.status).toBe(200);
  const inspectBody: unknown = await inspectRes.json();
  expect(isRecord(inspectBody) ? inspectBody["devPacing"] : null).toBe("realtime");
  expect(isRecord(inspectBody) ? inspectBody["alarmIntervalMs"] : null).toBe(1_000);
});

test("realtime pacing auto-steps queued MCP tasks immediately while live keeps them queued", async () => {
  const clock = 1_700_000_000_000;
  const ctx = setupPacingEnv("http://localhost:8787", () => clock);
  const world = await ctx.sector.initialize("s01-sf-bay", ctx.adapter.initialSectorUnits());

  ctx.adapter.setDevPacing("live");
  const liveOut = ctx.adapter.executeMcpTool(world, "unit-01", "extract", { material: "scrap_steel", target_kg: 10 }, undefined, clock);
  expect(liveOut.result).not.toContain("[CMD_REJECTED]");
  expect(ctx.adapter.state.agents["unit-01"]?.taskQueue.length).toBe(1);

  ctx.adapter.setDevPacing("realtime");
  ctx.adapter.executeMcpTool(world, "unit-01", "extract", { material: "scrap_steel", target_kg: 10 }, undefined, clock + 1_000);
  expect(ctx.adapter.state.agents["unit-01"]?.taskQueue.length).toBe(0);
});
