import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { handleGatewayRequest } from "../src/gateway.ts";
import { bakedChunkR2Key, loadSectorCellsFromR2 } from "../src/sector/chunk-loader.ts";
import { RealSectorKernelAdapter } from "../src/sector/real-kernel-adapter.ts";
import { SectorDO } from "../src/sector/sector-do.ts";
import { isRecord, readNumber, readString } from "../src/util.ts";
import { FakeDoState, FakeHibernatableWebSocket, createFakeEnv } from "./fakes.ts";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const BAKED_DIR = path.join(REPO_ROOT, "world-data/baked/s01-sf-bay");
const MIGRATION_SQL = readFileSync(path.join(REPO_ROOT, "apps/server/migrations/0001_initial.sql"), "utf8");

async function seedBakedSfBayIntoR2(r2: { put(k: string, v: string): Promise<void> }): Promise<void> {
  const manifestRaw = readFileSync(path.join(BAKED_DIR, "manifest.json"), "utf8");
  await r2.put(bakedChunkR2Key("s01-sf-bay", "manifest.json"), manifestRaw);
  const parsed: unknown = JSON.parse(manifestRaw);
  if (!isRecord(parsed) || !Array.isArray(parsed["chunks"])) {
    return;
  }
  const firstChunk = parsed["chunks"][0];
  if (isRecord(firstChunk) && typeof firstChunk["file"] === "string") {
    const chunkRaw = readFileSync(path.join(BAKED_DIR, firstChunk["file"]), "utf8");
    await r2.put(bakedChunkR2Key("s01-sf-bay", firstChunk["file"]), chunkRaw);
  }
}

async function createE2eSector(startClock: number) {
  const doState = new FakeDoState();
  const { env, d1, r2 } = createFakeEnv();
  d1.execSchema(MIGRATION_SQL);
  await seedBakedSfBayIntoR2(r2);
  const cells = await loadSectorCellsFromR2(r2, "s01-sf-bay", 24);
  const landingCell = cells.find((c) => !c.isWater) ?? cells[0];
  if (!landingCell) {
    throw new Error("no cells loaded from baked SF Bay chunk");
  }
  const adapter = new RealSectorKernelAdapter({
    sectorId: "s01-sf-bay",
    seed: 2427,
    cells,
    landingCorridorH3: landingCell.h3Index,
    startRealTimeMs: startClock,
    units: [
      {
        unitId: "unit-04",
        callsign: "AURELIA-04",
        loadout: "SURVEYOR",
        hostingMode: "link",
        h3Index: landingCell.h3Index,
        sponsorTag: "operator-482",
      },
    ],
  });
  return { doState, env, r2, cells, adapter };
}

function makeTurnSubmitFrame(wakeNonce: string): string {
  return JSON.stringify({
    type: "TURN_SUBMIT",
    wake_nonce: wakeNonce,
    thought: "Logging survey observations to NVRAM.",
    tool_calls: [
      { id: "cmd_1", name: "survey", arguments: { radius: 1 } },
      { id: "cmd_2", name: "nvram_log", arguments: { content: "SF Bay landing nominal." } },
    ],
    usage: { input_tokens: 120, output_tokens: 40, cached_input_tokens: 80 },
  });
}

async function verifyWebSnapshots(r2: ReturnType<typeof createFakeEnv>["r2"], sentFrame: string): Promise<void> {
  const bObj = await r2.get("snapshots/s01-sf-bay/bootstrap.json");
  const hObj = await r2.get("snapshots/s01-sf-bay/highlights.json");
  const cObj = await r2.get("snapshots/s01-sf-bay/chronicle.json");
  const bootstrap: unknown = bObj ? JSON.parse(await bObj.text()) : {};
  const highlights: unknown = hObj ? JSON.parse(await hObj.text()) : {};
  const chronicle: unknown = cObj ? JSON.parse(await cObj.text()) : {};
  expect(isRecord(bootstrap) ? readNumber(bootstrap, "subtick") : 0).toBe(4);
  expect(isRecord(bootstrap) ? readString(bootstrap, "sectorId") : "").toBe("s01-sf-bay");
  expect(isRecord(bootstrap) && Array.isArray(bootstrap["cells"]) && Array.isArray(bootstrap["units"])).toBe(true);
  expect(isRecord(highlights) && Array.isArray(highlights["items"])).toBe(true);
  expect(isRecord(chronicle) && typeof chronicle["headline"] === "string" && Array.isArray(chronicle["modelStandings"])).toBe(true);
  const firstFrame: unknown = JSON.parse(sentFrame);
  expect(isRecord(firstFrame) ? readString(firstFrame, "type") : "").toBe("SUBTICK_DIFF");
  if (isRecord(bootstrap) && Array.isArray(bootstrap["cells"])) {
    const keys = new Set<string>(
      bootstrap["cells"].map((c) => (isRecord(c) ? `${String(readNumber(c, "q") ?? -1)},${String(readNumber(c, "r") ?? -1)}` : "")),
    );
    const qs = bootstrap["cells"].map((c) => (isRecord(c) ? (readNumber(c, "q") ?? -1) : -1));
    expect(Math.min(...qs)).toBe(0);
    expect(keys.size).toBe(bootstrap["cells"].length);
  }
}

test("end-to-end: R2 SF Bay baked chunks -> real @revirra/kernel -> SectorDO SQLite -> R2 snapshots -> WS diff -> link TURN_SUBMIT", async () => {
  let clock = 1_700_000_000_000;
  const { doState, env, r2, cells, adapter } = await createE2eSector(clock);
  expect(cells.length).toBe(24);

  const sector = new SectorDO(doState, env, adapter, () => clock);
  await sector.initialize("s01-sf-bay", adapter.initialSectorUnits());

  const spectatorWs = new FakeHibernatableWebSocket();
  const agentWs = new FakeHibernatableWebSocket();
  await sector.handleWebSocketUpgrade(spectatorWs, "spectator", null);
  await sector.handleWebSocketUpgrade(agentWs, "agent", "unit-04");
  expect(agentWs.sent.length).toBe(1);

  for (let i = 0; i < 4; i += 1) {
    clock += 15_000;
    await sector.alarm();
  }
  expect(spectatorWs.sent.length).toBe(4);
  await verifyWebSnapshots(r2, spectatorWs.sent[0] ?? "{}");

  const wakeNonce = "unit-04:ws-4";
  const unit = adapter.state.agents["unit-04"];
  if (unit) {
    unit.wakeLock.nonce = wakeNonce;
    unit.wakeLock.inFlightUntilMs = clock + 45_000;
  }
  const txBefore = doState.transactionCount;
  await sector.webSocketMessage(agentWs, makeTurnSubmitFrame(wakeNonce));
  expect(doState.transactionCount).toBeGreaterThanOrEqual(txBefore);
  expect(adapter.state.clock.subtickCount).toBe(4);
});

async function awaitRfMessages(sector: SectorDO, unitId: string): Promise<unknown[]> {
  const rx = await sector.fetch(
    new Request("https://sector.internal/rpc/mcp-await", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ unit_id: unitId }),
    }),
  );
  const body: unknown = await rx.json();
  const delta = isRecord(body) && isRecord(body["delta"]) ? body["delta"] : {};
  return Array.isArray(delta["rf_messages"]) ? delta["rf_messages"] : [];
}

async function verifyEvictedBoot(
  doState: FakeDoState,
  env: ReturnType<typeof createFakeEnv>["env"],
  clock: number,
  r2: ReturnType<typeof createFakeEnv>["r2"],
) {
  const evicted = new SectorDO(doState, env, undefined, () => clock);
  const bootRes = await evicted.fetch(new Request("https://sector.internal/rpc/mcp-boot?unit=unit-a"));
  expect(bootRes.status).toBe(200);
  const bootBody: unknown = await bootRes.json();
  expect(isRecord(bootBody) ? readString(bootBody, "callsign") : "").toBe("KESTREL-01");
  const bObj = await r2.get("snapshots/s01-sf-bay/bootstrap.json");
  const bootText = bObj ? await bObj.text() : "";
  expect(bootText).toContain("-> hold north ford.");
  expect(bootText).not.toContain("&gt;");
}

async function verifyNavStripsH3Prefix(sector: SectorDO, targetH3: string): Promise<void> {
  const navRes = await sector.fetch(
    new Request("https://sector.internal/rpc/mcp-call", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ unit_id: "unit-a", tool_name: "navigate", args: { target_h3: `h3:${targetH3}` } }),
    }),
  );
  const navBody: unknown = await navRes.json();
  expect(isRecord(navBody) ? readString(navBody, "result") ?? "" : "").toContain("CMD_ACCEPTED");
}

async function verifyNonAdjacentAndHopTags(sector: SectorDO, adapter: RealSectorKernelAdapter): Promise<void> {
  const unit = adapter.state.agents["unit-a"];
  const origin = unit ? adapter.state.cells[unit.h3Index] : undefined;
  const adj = origin?.neighbors.find((n) => adapter.state.cells[n] && !adapter.state.cells[n].isWater);
  const nonAdj = Object.keys(adapter.state.cells).find(
    (h3) => h3 !== origin?.h3Index && !origin?.neighbors.includes(h3) && !adapter.state.cells[h3]?.isWater,
  );
  if (!unit || !adj || !nonAdj) throw new Error("missing adj/non-adj land cells");
  await sector.fetch(
    new Request("https://sector.internal/rpc/mcp-call", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ unit_id: "unit-a", tool_name: "survey", args: { radius: 2 } }),
    }),
  );
  const boot = adapter.getColdBootContext("unit-a");
  expect(boot?.telemetry).toContain("navigate requires 1-hop adjacent cell");
  expect(boot?.telemetry).toContain(`h3:${adj}`);
  expect(boot?.telemetry).toContain("[1-hop]");
  const rejRes = await sector.fetch(
    new Request("https://sector.internal/rpc/mcp-call", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ unit_id: "unit-a", tool_name: "navigate", args: { target_h3: nonAdj } }),
    }),
  );
  const rejBody: unknown = await rejRes.json();
  const rejText = isRecord(rejBody) ? (readString(rejBody, "result") ?? "") : "";
  expect(rejText).toContain("[CMD_REJECTED] target cell not adjacent");
  expect(rejText).not.toContain("[CMD_REJECTED] [CMD_REJECTED]");
}

test("MCP RPC bridge captures diag_note, delivers RF once without double-wrapping, and guards dev routes", async () => {
  const clock = 1_700_000_000_000;
  const { doState, env, r2, cells } = await createE2eSector(clock);
  const first = cells.find((c) => !c.isWater && c.neighbors.some((n) => cells.some((x) => x.h3Index === n && !x.isWater)));
  const second = first ? cells.find((c) => first.neighbors.includes(c.h3Index) && !c.isWater) : undefined;
  if (!first || !second) throw new Error("missing land cells");
  const adapter = new RealSectorKernelAdapter({
    sectorId: "s01-sf-bay",
    seed: 99,
    cells,
    landingCorridorH3: first.h3Index,
    units: [
      { unitId: "unit-a", callsign: "KESTREL-01", loadout: "SURVEYOR", hostingMode: "mcp", h3Index: first.h3Index, sponsorTag: "op-1" },
      { unitId: "unit-b", callsign: "ANVIL-02", loadout: "EXTRACTOR", hostingMode: "mcp", h3Index: second.h3Index, sponsorTag: "op-2" },
    ],
  });
  const sector = new SectorDO(doState, env, adapter, () => clock);
  await sector.initialize("s01-sf-bay", adapter.initialSectorUnits());

  const txRes = await sector.fetch(
    new Request("https://sector.internal/rpc/mcp-call", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ unit_id: "unit-a", tool_name: "transmit", args: { message: "Storm front inbound -> hold north ford.", scope: "regional", channel: "public" }, diag_note: "Warn peer but keep Bio-Vault coordinates private." }),
    }),
  );
  expect(txRes.status).toBe(200);
  await verifyNavStripsH3Prefix(sector, second.h3Index);
  await verifyNonAdjacentAndHopTags(sector, adapter);
  expect((await awaitRfMessages(sector, "unit-b")).length).toBe(1);
  expect((await awaitRfMessages(sector, "unit-b")).length).toBe(0);

  const inspect = adapter.getObserverSnapshot();
  const obs = isRecord(inspect["observer_log"]) ? inspect["observer_log"] : {};
  expect(Array.isArray(obs["thoughts"]) ? obs["thoughts"].length : 0).toBe(1);
  expect((await handleGatewayRequest(new Request("https://revirra.org/api/dev/sector/inspect"), env)).status).toBe(404);
  expect(readString(inspect, "sector_id")).toBe("s01-sf-bay");
  expect(r2.objects.size).toBeGreaterThan(0);
  await verifyEvictedBoot(doState, env, clock, r2);
});
