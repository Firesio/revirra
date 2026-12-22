import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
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
    kv: listNames("kv_namespaces", "binding"),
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
    kv: ["OAUTH_KV"],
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

  expectSameRuntimeSettings(parsed, prod);
});

/** What both levels must say about the entrypoints, pages, limits and the OAuth store. */
function expectSameRuntimeSettings(parsed: Record<string, unknown>, prod: Record<string, unknown>): void {
  const cachedEntrypoint = { PublicSnapshots: { type: "worker", cache: { enabled: true } } };
  for (const block of [parsed, prod]) {
    expect(block["exports"]).toEqual(cachedEntrypoint);
    expect(block["assets"], "pages are static: only the API reaches the Worker first").toEqual(parsed["assets"]);
    expect(block["cache"], "caching the default entrypoint would cache private replies").toBeUndefined();
    expect(block["limits"]).toBeUndefined();
    expect(block["triggers"], "the daily cleanup of the OAuth store").toEqual({ crons: ["17 4 * * *"] });
    expect(block["compatibility_flags"], "client metadata documents and hung-up waits").toEqual(["nodejs_compat", "global_fetch_strictly_public", "enable_request_signal"]);
    expect(block["upload_source_maps"]).toBe(true);
    expect(block["vars"]).toMatchObject({ AI_ENABLED: "false" });
  }
}

test("migrations/shipped.json SHA-256 lock matches every migration, and misses none", () => {
  const shippedRaw: unknown = JSON.parse(readFileSync(path.join(SERVER_ROOT, "migrations/shipped.json"), "utf8"));
  const entries = isRecord(shippedRaw) && Array.isArray(shippedRaw["migrations"]) ? shippedRaw["migrations"].filter(isRecord) : [];
  for (const entry of entries) {
    const sqlBytes = readFileSync(path.join(SERVER_ROOT, String(entry["file"])));
    expect(createHash("sha256").update(sqlBytes).digest("hex")).toBe(String(entry["sha256"]));
  }
  const onDisk = ["migrations", "server/db/world-migrations"].flatMap((dir) =>
    readdirSync(path.join(SERVER_ROOT, dir)).filter((name) => name.endsWith(".sql")).map((name) => `${dir}/${name}`),
  );
  expect(entries.map((entry) => entry["file"]).sort()).toEqual(onDisk.sort());
  expect(onDisk.length).toBeGreaterThan(1);
});
