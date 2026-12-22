import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "vitest";
import { SectorDO } from "../src/sector/sector-do.ts";
import { FakeDoState, createFakeEnv } from "./fakes.ts";
import { START_MS, post } from "./world-fixtures.ts";

const BAKED = path.resolve(import.meta.dirname, "../../../world-data/baked/s01-sf-bay");

async function seedBakedPack(r2: ReturnType<typeof createFakeEnv>["r2"]): Promise<void> {
  const manifest = readFileSync(path.join(BAKED, "manifest.json"), "utf8");
  await r2.put("baked/s01-sf-bay/manifest.json", manifest);
  for (const file of manifest.match(/chunk-[0-9a-f]+(-p\d)?\.json/g) ?? []) {
    await r2.put(`baked/s01-sf-bay/${file}`, readFileSync(path.join(BAKED, file), "utf8"));
  }
}

test("a fresh SectorDO builds the baked world and accepts a first deployment", async () => {
  const doState = new FakeDoState();
  const { env, r2 } = createFakeEnv();
  await seedBakedPack(r2);
  const sector = new SectorDO(doState, env, null, () => START_MS);

  const status: unknown = await (await sector.fetch(new Request("https://sector.internal/status"))).json();
  expect(status).toMatchObject({ mode: "IDLE_SLEEP", units: 0 });
  expect(r2.objects.has("snapshots/s01-sf-bay/bootstrap.json")).toBe(true);

  const deployed = await post(sector, "/rpc/sponsor", { kind: "deploy", sponsor_id: "mars-trust", payload: { loadout: "SURVEYOR" } });
  expect(deployed).toMatchObject({ ok: true, unit_id: "unit-01" });
  expect(doState.alarmMs).not.toBeNull();

  const call = await post(sector, "/rpc/mcp-call", { sponsor_id: "mars-trust", tool_name: "survey", args: {} });
  expect(call["ok"]).toBe(true);
  expect(String(call["result"])).not.toContain("CMD_REJECTED");
});

test("without a baked pack the sector reports it is not ready instead of accepting commands", async () => {
  const { env } = createFakeEnv();
  const sector = new SectorDO(new FakeDoState(), env);
  const res = await sector.fetch(new Request("https://sector.internal/rpc/sponsor", { method: "POST", body: "{}" }));
  expect(res.status).toBe(503);
});
