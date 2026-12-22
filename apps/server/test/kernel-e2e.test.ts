import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "vitest";
import { handleGatewayRequest } from "../src/gateway.ts";
import { bakedChunkR2Key, loadSectorCellsFromR2 } from "../src/sector/chunk-loader.ts";
import { SectorKernel } from "../src/sector/kernel-adapter.ts";
import { SectorDO } from "../src/sector/sector-do.ts";
import { isRecord, readNumber, readString } from "../src/util.ts";
import { FakeDoState, FakeHibernatableWebSocket, createFakeEnv } from "./fakes.ts";
import { START_MS, deploy, post } from "./world-fixtures.ts";

const BAKED_DIR = path.resolve(import.meta.dirname, "../../../world-data/baked/s01-sf-bay");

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

/** A kernel on the baked SF Bay cells, landing on a cell that has a land neighbour. */
async function createE2eSector() {
  const doState = new FakeDoState();
  const { env, r2 } = createFakeEnv();
  await seedBakedSfBayIntoR2(r2);
  const cells = await loadSectorCellsFromR2(r2, "s01-sf-bay", 24);
  const landing = cells.find((c) => !c.isWater && c.neighbors.some((n) => cells.some((x) => x.h3Index === n && !x.isWater)));
  if (!landing) throw new Error("no land cells loaded from baked SF Bay chunk");
  const kernel = new SectorKernel({ sectorId: "s01-sf-bay", seed: 2427, cells, landingCorridorH3: landing.h3Index, startRealTimeMs: START_MS });
  return { doState, env, r2, cells, kernel };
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
  expect(isRecord(chronicle) && typeof chronicle["headline"] === "string" && Array.isArray(chronicle["nodeStandings"])).toBe(true);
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

test("end-to-end: R2 SF Bay baked chunks -> real @revirra/kernel -> SectorDO SQLite -> R2 snapshots -> WS diff", async () => {
  let clock = START_MS;
  const { doState, env, r2, cells, kernel } = await createE2eSector();
  expect(cells.length).toBe(24);
  deploy(kernel, "operator-482", { loadout: "SURVEYOR", callsign: "AURELIA-04" });

  const sector = new SectorDO(doState, env, kernel, () => clock);
  const spectatorWs = new FakeHibernatableWebSocket();
  await sector.handleSpectatorUpgrade(spectatorWs);

  for (let i = 0; i < 4; i += 1) {
    clock += 15_000;
    await sector.alarm();
  }
  expect(spectatorWs.sent.length).toBe(4);
  await verifyWebSnapshots(r2, spectatorWs.sent[0] ?? "{}");
  expect(kernel.state.clock.subtickCount).toBe(4);
});

async function awaitRfMessages(sector: SectorDO, sponsorId: string): Promise<unknown[]> {
  const body = await post(sector, "/rpc/mcp-await", { sponsor_id: sponsorId, first: false });
  const delta = isRecord(body["delta"]) ? body["delta"] : {};
  return Array.isArray(delta["rf_messages"]) ? delta["rf_messages"] : [];
}

async function verifyEvictedBoot(doState: FakeDoState, env: ReturnType<typeof createFakeEnv>["env"], clock: number, r2: ReturnType<typeof createFakeEnv>["r2"]) {
  const evicted = new SectorDO(doState, env, null, () => clock);
  const node = await post(evicted, "/rpc/mcp-node", { sponsor_id: "op-1" });
  expect(node["units"]).toMatchObject([{ callsign: "KESTREL-01" }]);
  await evicted.alarm(); // R2 writes are rate-limited; the next sub-tick publishes
  const bObj = await r2.get("snapshots/s01-sf-bay/bootstrap.json");
  const bootText = bObj ? await bObj.text() : "";
  expect(bootText).toContain("-> hold north ford.");
  expect(bootText).not.toContain("&gt;");
}

async function command(sector: SectorDO, tool: string, args: Record<string, unknown>, diagNote?: string): Promise<string> {
  const body = await post(sector, "/rpc/mcp-call", { sponsor_id: "op-1", tool_name: tool, args, diag_note: diagNote });
  return readString(body, "result") ?? "";
}

async function verifyNonAdjacentAndHopTags(sector: SectorDO, kernel: SectorKernel): Promise<void> {
  const unit = kernel.state.agents["unit-01"];
  const origin = unit ? kernel.state.cells[unit.h3Index] : undefined;
  const adj = origin?.neighbors.find((n) => kernel.state.cells[n] && !kernel.state.cells[n].isWater);
  const nonAdj = Object.keys(kernel.state.cells).find(
    (h3) => h3 !== origin?.h3Index && !origin?.neighbors.includes(h3) && !kernel.state.cells[h3]?.isWater,
  );
  if (!unit || !adj || !nonAdj) throw new Error("missing adj/non-adj land cells");
  await command(sector, "survey", { radius: 2 });
  const telemetry = kernel.briefing("unit-01")?.telemetry;
  expect(telemetry).toContain("navigate requires 1-hop adjacent cell");
  expect(telemetry).toContain(`h3:${adj}`);
  expect(telemetry).toContain("[1-hop]");
  const rejText = await command(sector, "navigate", { target_h3: nonAdj });
  expect(rejText).toContain("[CMD_REJECTED] target cell not adjacent");
  expect(rejText).not.toContain("[CMD_REJECTED] [CMD_REJECTED]");
}

test("sector RPC captures diag_note, delivers RF once without double-wrapping, and guards dev routes", async () => {
  const { doState, env, r2, kernel } = await createE2eSector();
  deploy(kernel, "op-1", { loadout: "SURVEYOR", callsign: "KESTREL-01" });
  deploy(kernel, "op-2", { loadout: "EXTRACTOR", callsign: "ANVIL-02" });
  const sector = new SectorDO(doState, env, kernel, () => START_MS);
  const home = kernel.state.cells[kernel.state.landingCorridorH3];
  const next = home?.neighbors.find((n) => kernel.state.cells[n] && !kernel.state.cells[n].isWater);
  if (!next) throw new Error("missing land neighbour");

  await command(sector, "transmit", { message: "Storm front inbound -> hold north ford.", scope: "regional", channel: "public" }, "Warn peer but keep Bio-Vault coordinates private.");
  expect(await command(sector, "navigate", { target_h3: `h3:${next}` })).toContain("CMD_ACCEPTED");
  await verifyNonAdjacentAndHopTags(sector, kernel);
  expect((await awaitRfMessages(sector, "op-2")).length).toBe(1);
  expect((await awaitRfMessages(sector, "op-2")).length).toBe(0);

  const inspect = kernel.observerSnapshot();
  const obs = isRecord(inspect["observer_log"]) ? inspect["observer_log"] : {};
  expect(Array.isArray(obs["thoughts"]) ? obs["thoughts"].length : 0).toBe(1);
  expect((await handleGatewayRequest(new Request("https://revirra.org/api/dev/sector/inspect"), env)).status).toBe(404);
  expect(readString(inspect, "sector_id")).toBe("s01-sf-bay");
  expect(r2.objects.size).toBeGreaterThan(0);
  await verifyEvictedBoot(doState, env, START_MS, r2);
});
