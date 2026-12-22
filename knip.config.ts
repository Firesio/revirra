import type { KnipConfig } from "knip";

/** React Router, Vite, Vitest and Wrangler entries come from knip's plugins. */
const config: KnipConfig = {
  workspaces: {
    ".": { entry: ["tools/**/*.test.ts"] },
    // The AI base is unused on purpose until a first feature exists (decisions D-32).
    // `migrations.d.ts` types the file drizzle-kit writes beside it, which knip resolves instead.
    "apps/web": { entry: ["server/ai/index.ts"], ignore: ["server/db/world-migrations/migrations.d.ts"] },
  },
};

export default config;
