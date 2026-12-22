import type { KnipConfig } from "knip";

/** React Router, Vite, Vitest and Wrangler entries come from knip's plugins. */
const config: KnipConfig = {
  workspaces: {
    ".": { entry: ["tools/**/*.test.ts"] },
    "apps/web": {},
  },
};

export default config;
