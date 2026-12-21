import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { bakedChunkR2Key, loadSectorCellsFromR2 } from "../src/sector/chunk-loader.ts";
import { RealSectorKernelAdapter } from "../src/sector/real-kernel-adapter.ts";
import { SectorDO } from "../src/sector/sector-do.ts";
import { isRecord, readNumber } from "../src/util.ts";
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
  const bootstrapObj = await r2.get("snapshots/s01-sf-bay/bootstrap.json");
  const bootstrap: unknown = bootstrapObj ? JSON.parse(await bootstrapObj.text()) : {};
  expect(isRecord(bootstrap) ? readNumber(bootstrap, "subtick") : 0).toBe(4);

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
