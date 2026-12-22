import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";

const SERVER_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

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
    ratelimits: listNames("ratelimits", "name"),
    unsafe: Object.keys(isRecord(config["unsafe"]) ? config["unsafe"] : {}),
    ai: [String(ai["binding"] ?? "")],
    version: [String(versionMeta["binding"] ?? "")],
    assets: [String(assets["binding"] ?? "")],
  };
}

test("wrangler.jsonc declares identical bindings at top level and env.production, with no Queue binding and AI in production only", () => {
  const raw = readFileSync(path.join(SERVER_ROOT, "wrangler.jsonc"), "utf8");
  // JSONC: the config explains itself in whole-line comments.
  const parsed: unknown = JSON.parse(raw.replace(/^\s*\/\/.*$/gm, ""));
  expect(isRecord(parsed)).toBe(true);
  if (!isRecord(parsed)) {
    return;
  }
  const envBlock = isRecord(parsed["env"]) ? parsed["env"] : {};
  const prod = isRecord(envBlock["production"]) ? envBlock["production"] : {};

  // The one exception: an AI binding is remote-only and would make local dev demand a login.
  expect(extractBindingNames(prod)).toEqual({ ...extractBindingNames(parsed), ai: ["AI"] });
  expect(extractBindingNames(parsed)).toEqual({
    d1: ["DB"],
    r2: ["WORLD_BUCKET"],
    durable: ["WORLD_DO"],
    queueProducers: [],
    ratelimits: ["AI_LIMITER", "AUTH_LIMITER", "SPONSOR_LIMITER"],
    unsafe: [],
    ai: [""],
    version: ["CF_VERSION_METADATA"],
    assets: ["ASSETS"],
  });

  const migrations = Array.isArray(parsed["migrations"]) ? parsed["migrations"] : [];
  expect(migrations).toEqual([
    { tag: "v1", new_sqlite_classes: ["SectorDO"] },
    { tag: "v2", new_sqlite_classes: ["WorldDO"], deleted_classes: ["SectorDO"] },
  ]);

  const cachedEntrypoint = { PublicSnapshots: { type: "worker", cache: { enabled: true } } };
  for (const block of [parsed, prod]) {
    expect(block["exports"]).toEqual(cachedEntrypoint);
    expect(block["assets"], "pages are static: only the API reaches the Worker first").toEqual(parsed["assets"]);
    expect(block["cache"], "caching the default entrypoint would cache private replies").toBeUndefined();
    expect(block["limits"]).toBeUndefined();
    expect(block["vars"]).toMatchObject({ AI_ENABLED: "false" });
  }
});

test("migrations/shipped.json SHA-256 lock matches every migration", () => {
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
