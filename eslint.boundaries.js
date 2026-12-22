import boundaries from "eslint-plugin-boundaries";

const ELEMENT_DESCRIPTORS = [
  { type: "kernel-src", pattern: "packages/kernel/src", partialMatch: false },
  { type: "kernel-test", pattern: "packages/kernel/test", partialMatch: false },
  { type: "catalogue-src", pattern: "packages/catalogue/src", partialMatch: false },
  { type: "catalogue-test", pattern: "packages/catalogue/test", partialMatch: false },
  { type: "contract-src", pattern: "packages/contract/src", partialMatch: false },
  { type: "evals-src", pattern: "packages/evals/src", partialMatch: false },
  { type: "evals-test", pattern: "packages/evals/test", partialMatch: false },
  // The first match wins: the game is listed before the rest of `app`.
  { type: "game", pattern: "apps/web/app/game", partialMatch: false },
  { type: "ui", pattern: "apps/web/app/ui", partialMatch: false },
  { type: "shared", pattern: "apps/web/app/shared", partialMatch: false },
  { type: "routes", pattern: "apps/web/app", partialMatch: false },
  { type: "server-ai", pattern: "apps/web/server/ai", partialMatch: false },
  { type: "server", pattern: "apps/web/server", partialMatch: false },
  { type: "workers", pattern: "apps/web/workers", partialMatch: false },
  { type: "game-test", pattern: "apps/web/test/game", partialMatch: false },
  { type: "server-test", pattern: "apps/web/test/server", partialMatch: false },
  { type: "site-test", pattern: "apps/web/test/site", partialMatch: false },
  { type: "tools", pattern: "tools", partialMatch: false },
];

const FILE_DESCRIPTORS = [
  // The world and the MCP surface never reach a model (decisions D-32).
  { pattern: ["apps/web/server/world/**", "apps/web/server/mcp/**"], category: "ai-free" },
  {
    pattern: [
      "eslint.config.js",
      "eslint.boundaries.js",
      "vitest.node.config.ts",
      "vitest.*.config.ts",
      "apps/web/vite.config.ts",
      "apps/web/drizzle.config.ts",
      "apps/web/drizzle.world.config.ts",
      "apps/web/vitest.config.ts",
      "apps/web/react-router.config.ts",
      "knip.config.ts",
    ],
    category: "root-config",
  },
  // Checks the built pages; runs inside React Router's build.
  { pattern: ["apps/web/site-build.ts", "apps/web/site-checks.ts"], category: "site-build" },
];

const REACT = ["react", "react-*", "react/*"];
const NON_UI_FORBIDDEN_EXTERNALS = ["cloudflare:*", ...REACT];

const BOUNDARY_POLICIES = [
  {
    from: { element: { type: "kernel-src" } },
    allow: [{ to: { element: { type: "kernel-src" } } }],
    message:
      "packages/kernel/src must remain pure and import only itself (forbidden target: {{ dependency.source }}).",
  },
  {
    from: { element: { type: "kernel-test" } },
    allow: [
      { to: { element: { types: ["kernel-src", "kernel-test", "catalogue-src"] } } },
      { to: { module: { origin: "core" } } },
      { to: { module: { origin: "external", source: ["vitest", "vitest/*"] } } },
    ],
  },
  {
    from: { element: { type: "catalogue-src" } },
    allow: [
      { to: { element: { types: ["catalogue-src"] } } },
      { to: { module: { origin: "external", source: ["zod", "zod/*"] } } },
    ],
  },
  {
    from: { element: { type: "catalogue-test" } },
    allow: [
      { to: { element: { types: ["catalogue-src", "catalogue-test", "kernel-src"] } } },
      { to: { module: { origin: "external", source: ["vitest", "vitest/*"] } } },
    ],
  },
  {
    from: { element: { type: "contract-src" } },
    allow: [
      { to: { element: { types: ["contract-src"] } } },
      { to: { module: { origin: "external", source: ["zod", "zod/*"] } } },
    ],
    message: "packages/contract may import only zod and itself (forbidden target: {{ dependency.source }}).",
  },
  {
    from: { element: { type: "evals-src" } },
    allow: [
      { to: { element: { types: ["evals-src", "kernel-src", "catalogue-src", "server"] } } },
      { to: { module: { origin: ["core", "external"] } } },
    ],
    disallow: [{ to: { module: { source: NON_UI_FORBIDDEN_EXTERNALS } } }],
  },
  {
    from: { element: { type: "evals-test" } },
    allow: [
      { to: { element: { types: ["evals-src", "evals-test", "kernel-src", "catalogue-src", "server"] } } },
      { to: { module: { origin: ["core", "external"] } } },
    ],
    disallow: [{ to: { module: { source: NON_UI_FORBIDDEN_EXTERNALS } } }],
  },
  {
    from: { element: { type: "ui" } },
    allow: [
      { to: { element: { type: "ui" } } },
      { to: { module: { origin: "external" } } },
    ],
    disallow: [{ to: { module: { source: ["cloudflare:*"] } } }],
  },
  {
    from: { element: { type: "shared" } },
    allow: [{ to: { element: { type: "shared" } } }],
  },
  {
    from: { element: { type: "game" } },
    allow: [
      { to: { element: { types: ["game", "ui", "shared", "kernel-src", "contract-src"] } } },
      { to: { module: { origin: "external" } } },
    ],
    disallow: [{ to: { module: { source: ["cloudflare:*"] } } }],
  },
  {
    from: { element: { type: "routes" } },
    allow: [
      { to: { element: { types: ["routes", "game", "ui", "shared", "kernel-src", "contract-src"] } } },
      { to: { module: { origin: ["core", "external"] } } },
    ],
    disallow: [{ to: { module: { source: ["cloudflare:*"] } } }],
  },
  {
    from: { element: { type: "server" } },
    allow: [
      { to: { element: { types: ["server", "server-ai", "kernel-src", "catalogue-src", "contract-src"] } } },
      { to: { module: { origin: ["core", "external"] } } },
    ],
    disallow: [{ to: { module: { source: REACT } } }],
  },
  {
    from: { element: { type: "server-ai" } },
    allow: [
      { to: { element: { types: ["server-ai"] } } },
      { to: { module: { origin: ["core", "external"] } } },
    ],
    disallow: [{ to: { module: { source: REACT } } }],
  },
  // After the server's own policy: the last match wins.
  {
    from: { file: { categories: "ai-free" } },
    disallow: [{ to: { element: { type: "server-ai" } } }],
    message: "The world and MCP never call a model (decisions D-32): {{ dependency.source }} is off limits here.",
  },
  {
    from: { element: { type: "workers" } },
    allow: [
      { to: { element: { types: ["workers", "server"] } } },
      // `react-router` renders the pages in `vite dev`.
      { to: { module: { origin: "external" } } },
    ],
    disallow: [{ to: { module: { source: ["react", "react/*", "react-dom", "react-dom/*"] } } }],
  },
  {
    from: { element: { type: "game-test" } },
    allow: [
      { to: { element: { types: ["game", "game-test", "shared", "kernel-src", "contract-src"] } } },
      { to: { module: { origin: ["core", "external"] } } },
    ],
    disallow: [{ to: { module: { source: ["cloudflare:*"] } } }],
  },
  {
    from: { element: { type: "server-test" } },
    allow: [
      { to: { element: { types: ["server", "server-ai", "server-test", "kernel-src", "catalogue-src", "contract-src"] } } },
      { to: { module: { origin: ["core", "external"] } } },
    ],
    disallow: [{ to: { module: { source: REACT } } }],
  },
  {
    from: { element: { type: "site-test" } },
    allow: [
      { to: { element: { types: ["shared", "site-test"] } } },
      { to: { file: { categories: "site-build" } } },
      { to: { module: { origin: ["core", "external"] } } },
    ],
  },
  {
    from: { file: { categories: "site-build" } },
    allow: [
      { to: { element: { type: "shared" } } },
      { to: { file: { categories: "site-build" } } },
      { to: { module: { origin: ["core", "external"] } } },
    ],
  },
  {
    from: { element: { type: "tools" } },
    allow: [
      { to: { element: { types: ["tools"] } } },
      { to: { file: { categories: "root-config" } } },
      { to: { module: { origin: ["core", "external"] } } },
    ],
  },
  {
    from: { file: { categories: "root-config" } },
    allow: [
      { to: { file: { categories: ["root-config", "site-build"] } } },
      { to: { element: { type: "shared" } } },
      { to: { module: { origin: ["core", "external"] } } },
    ],
  },
];

export const boundariesConfig = {
  plugins: {
    boundaries,
  },
  settings: {
    "boundaries/elements": ELEMENT_DESCRIPTORS,
    "boundaries/files": FILE_DESCRIPTORS,
    "boundaries/flag-as-external": {
      unresolvableAlias: true,
      inNodeModules: true,
      customSourcePatterns: ["cloudflare:*", "virtual:*"],
    },
    "import/resolver": {
      typescript: {
        alwaysTryTypes: true,
        noWarnOnMultipleProjects: true,
        project: [
          "./tsconfig.json",
          "./packages/*/tsconfig.json",
          "./apps/*/tsconfig.json",
          "./apps/*/tsconfig.worker.json",
        ],
      },
    },
  },
  rules: {
    "boundaries/no-unknown-files": "error",
    "boundaries/no-unknown-dependencies": "error",
    "boundaries/no-ignored-dependencies": "error",
    "boundaries/dependencies": [
      "error",
      {
        default: "disallow",
        checkAllOrigins: true,
        checkUnknownLocals: true,
        policies: BOUNDARY_POLICIES,
      },
    ],
  },
};
