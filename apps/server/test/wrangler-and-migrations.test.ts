import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { isRecord } from "../src/util.ts";

const SERVER_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function extractBindingNames(config: Record<string, unknown>): Record<string, string[]> {
  const listNames = (key: string, field: string): string[] => {
    const arr = config[key];
    if (!Array.isArray(arr)) {
      return [];
    }
    return arr
      .filter((item): item is Record<string, unknown> => isRecord(item))
      .map((item) => String(item[field] ?? ""))
      .sort();
  };
  const durable = isRecord(config["durable_objects"]) ? config["durable_objects"] : {};
  const queues = isRecord(config["queues"]) ? config["queues"] : {};
  const unsafe = isRecord(config["unsafe"]) ? config["unsafe"] : {};
  const ai = isRecord(config["ai"]) ? config["ai"] : {};
  const versionMeta = isRecord(config["version_metadata"]) ? config["version_metadata"] : {};
  const assets = isRecord(config["assets"]) ? config["assets"] : {};
  return {
    d1: listNames("d1_databases", "binding"),
    r2: listNames("r2_buckets", "binding"),
    durable: listNames.call(null, "durable_objects", "name").concat(
      Array.isArray(durable["bindings"])
        ? durable["bindings"].filter((i): i is Record<string, unknown> => isRecord(i)).map((i) => String(i["name"]))
        : [],
    ),
    queueProducers: Array.isArray(queues["producers"])
      ? queues["producers"].filter((i): i is Record<string, unknown> => isRecord(i)).map((i) => String(i["binding"]))
      : [],
    unsafe: Array.isArray(unsafe["bindings"])
      ? unsafe["bindings"].filter((i): i is Record<string, unknown> => isRecord(i)).map((i) => String(i["name"]))
      : [],
    ai: [String(ai["binding"] ?? "")],
    version: [String(versionMeta["binding"] ?? "")],
    assets: [String(assets["binding"] ?? "")],
  };
}

test("wrangler.jsonc declares identical bindings at top level and env.production with Queue pacing", () => {
  const raw = readFileSync(path.join(SERVER_ROOT, "wrangler.jsonc"), "utf8");
  const parsed: unknown = JSON.parse(raw);
  expect(isRecord(parsed)).toBe(true);
  if (!isRecord(parsed)) {
    return;
  }
  const envBlock = isRecord(parsed["env"]) ? parsed["env"] : {};
  const prod = isRecord(envBlock["production"]) ? envBlock["production"] : {};

  expect(extractBindingNames(parsed)).toEqual(extractBindingNames(prod));
  expect(extractBindingNames(parsed)).toEqual({
    d1: ["DB"],
    r2: ["WORLD_BUCKET"],
    durable: ["SECTOR_DO"],
    queueProducers: ["WAKE_QUEUE"],
    unsafe: ["AUTH_LIMITER"],
    ai: ["AI"],
    version: ["CF_VERSION_METADATA"],
    assets: ["ASSETS"],
  });

  const migrations = Array.isArray(parsed["migrations"]) ? parsed["migrations"] : [];
  const firstMigration = isRecord(migrations[0]) ? migrations[0] : {};
  expect(firstMigration["new_sqlite_classes"]).toEqual(["SectorDO"]);

  const queues = isRecord(parsed["queues"]) ? parsed["queues"] : {};
  const consumers = Array.isArray(queues["consumers"]) ? queues["consumers"] : [];
  const wakeConsumer = isRecord(consumers[0]) ? consumers[0] : {};
  expect(wakeConsumer["max_batch_size"]).toBe(1);
  expect(wakeConsumer["max_concurrency"]).toBe(2);
  expect(typeof wakeConsumer["dead_letter_queue"]).toBe("string");
});

test("migrations/shipped.json SHA-256 lock matches 0001_initial.sql exactly", () => {
  const shippedRaw: unknown = JSON.parse(readFileSync(path.join(SERVER_ROOT, "migrations/shipped.json"), "utf8"));
  expect(isRecord(shippedRaw)).toBe(true);
  if (!isRecord(shippedRaw) || !Array.isArray(shippedRaw["migrations"])) {
    return;
  }
  for (const entry of shippedRaw["migrations"]) {
    expect(isRecord(entry)).toBe(true);
    if (!isRecord(entry)) {
      continue;
    }
    const file = String(entry["file"]);
    const expectedHash = String(entry["sha256"]);
    const sqlBytes = readFileSync(path.join(SERVER_ROOT, "migrations", file));
    const actualHash = createHash("sha256").update(sqlBytes).digest("hex");
    expect(actualHash).toBe(expectedHash);
  }
});
