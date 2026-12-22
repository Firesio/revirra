/** `WorldDO` migrations, bundled into the Worker and applied when the object starts. */

import { defineConfig } from "drizzle-kit";

export default defineConfig({ dialect: "sqlite", driver: "durable-sqlite", schema: "./server/db/world-schema.ts", out: "./server/db/world-migrations" });
