import type { KnipConfig } from "knip";

/** React Router, Vite, Vitest and Wrangler entries come from knip's plugins. */
const config: KnipConfig = {
  // `packages/` is rebuilt separately; its unused exports are settled there.
  ignoreIssues: { "packages/**": ["exports", "types"] },
  workspaces: {
    ".": { entry: ["tools/**/*.test.ts"] },
    "apps/web": {},
  },
};

export default config;
