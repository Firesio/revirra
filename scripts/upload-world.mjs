#!/usr/bin/env node
/**
 * Uploads the baked sector pack to the world R2 bucket. A sector with no saved
 * state builds its world from these objects on first request.
 *
 *   node scripts/upload-world.mjs            # local `wrangler dev` bucket
 *   node scripts/upload-world.mjs --prod     # remote production bucket
 */

import { execFileSync } from "node:child_process";
import { readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SECTOR = "s01-sf-bay";
const prod = process.argv.includes("--prod");
const bucket = prod ? "revirra-world-prod" : "revirra-world-dev";
const source = path.join(ROOT, "world-data", "baked", SECTOR);

for (const file of readdirSync(source).filter((name) => name.endsWith(".json"))) {
  execFileSync(
    "pnpm",
    ["exec", "wrangler", "r2", "object", "put", `${bucket}/baked/${SECTOR}/${file}`, "--file", path.join(source, file), "--content-type", "application/json", prod ? "--remote" : "--local"],
    { cwd: path.join(ROOT, "apps", "server"), stdio: "inherit" },
  );
}
