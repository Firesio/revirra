/** D1 migrations, applied by `wrangler d1 migrations apply`. `pnpm db:generate` writes them. */

import { defineConfig } from "drizzle-kit";

export default defineConfig({ dialect: "sqlite", schema: "./server/db/schema.ts", out: "./migrations" });
