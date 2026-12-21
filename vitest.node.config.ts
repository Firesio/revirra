import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: [
      "packages/kernel/**/*.test.ts",
      "packages/spike-cli/**/*.test.ts",
      "packages/link-cli/**/*.test.ts",
      "tools/**/*.test.ts",
    ],
    exclude: [
      "**/node_modules/**",
      "**/dist/**",
      "apps/server/**",
      "apps/web/**",
    ],
  },
});
