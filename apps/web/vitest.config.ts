import path from "node:path";
import { cloudflareTest, readD1Migrations } from "@cloudflare/vitest-plugin";
import { defineConfig } from "vitest/config";

/** Reads files from disk, so it runs in Node like the browser code's tests. */
const CONFIG_TEST = "test/server/wrangler-and-migrations.test.ts";

const workerd = cloudflareTest(async () => ({
  main: "./workers/app.ts",
  wrangler: { configPath: "./wrangler.jsonc" },
  miniflare: {
    assets: { directory: path.resolve(import.meta.dirname, "public"), binding: "ASSETS" },
    bindings: { TEST_MIGRATIONS: await readD1Migrations(path.resolve(import.meta.dirname, "migrations")) },
  },
}));

export default defineConfig({
  test: {
    projects: [
      { test: { name: "node", environment: "node", include: ["test/game/**/*.test.ts", "test/site/**/*.test.ts", CONFIG_TEST] } },
      {
        plugins: [workerd],
        // Tests call the gateway themselves; the pages `vite dev` renders are not part of them.
        define: { "import.meta.env.DEV": "false" },
        test: { name: "workerd", include: ["test/server/**/*.test.ts"], exclude: [CONFIG_TEST] },
      },
    ],
  },
});
