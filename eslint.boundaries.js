import boundaries from "eslint-plugin-boundaries";

const ELEMENT_DESCRIPTORS = [
  { type: "kernel-src", pattern: "packages/kernel/src", partialMatch: false },
  { type: "kernel-test", pattern: "packages/kernel/test", partialMatch: false },
  { type: "catalogue-src", pattern: "packages/catalogue/src", partialMatch: false },
  { type: "catalogue-test", pattern: "packages/catalogue/test", partialMatch: false },
  { type: "evals-src", pattern: "packages/evals/src", partialMatch: false },
  { type: "evals-test", pattern: "packages/evals/test", partialMatch: false },
  { type: "server-src", pattern: "apps/server/src", partialMatch: false },
  { type: "server-test", pattern: "apps/server/test", partialMatch: false },
  { type: "web-src", pattern: "apps/web/src", partialMatch: false },
  { type: "web-test", pattern: "apps/web/test", partialMatch: false },
  { type: "tools", pattern: "tools", partialMatch: false },
];

const FILE_DESCRIPTORS = [
  {
    pattern: [
      "eslint.config.js",
      "eslint.boundaries.js",
      "vitest.node.config.ts",
      "vitest.*.config.ts",
      "apps/web/vite.config.ts",
    ],
    category: "root-config",
  },
];

const NON_UI_FORBIDDEN_EXTERNALS = ["cloudflare:*", "react", "react-*", "react/*"];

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
    from: { element: { type: "evals-src" } },
    allow: [
      { to: { element: { types: ["evals-src", "kernel-src", "catalogue-src", "server-src"] } } },
      { to: { module: { origin: ["core", "external"] } } },
    ],
    disallow: [{ to: { module: { source: NON_UI_FORBIDDEN_EXTERNALS } } }],
  },
  {
    from: { element: { type: "evals-test" } },
    allow: [
      { to: { element: { types: ["evals-src", "evals-test", "kernel-src", "catalogue-src", "server-src"] } } },
      { to: { module: { origin: ["core", "external"] } } },
    ],
    disallow: [{ to: { module: { source: NON_UI_FORBIDDEN_EXTERNALS } } }],
  },
  {
    from: { element: { type: "server-src" } },
    allow: [
      { to: { element: { types: ["server-src", "kernel-src", "catalogue-src"] } } },
      { to: { module: { origin: ["core", "external"] } } },
    ],
    disallow: [{ to: { module: { source: ["react", "react-*", "react/*"] } } }],
  },
  {
    from: { element: { type: "server-test" } },
    allow: [
      {
        to: {
          element: { types: ["server-src", "server-test", "kernel-src", "catalogue-src"] },
        },
      },
      { to: { module: { origin: ["core", "external"] } } },
    ],
    disallow: [{ to: { module: { source: ["react", "react-*", "react/*"] } } }],
  },
  {
    from: { element: { type: "web-src" } },
    allow: [
      { to: { element: { types: ["web-src", "kernel-src"] } } },
      { to: { module: { origin: "external" } } },
    ],
    disallow: [{ to: { module: { source: ["cloudflare:*"] } } }],
  },
  {
    from: { element: { type: "web-test" } },
    allow: [
      { to: { element: { types: ["web-src", "web-test", "kernel-src"] } } },
      { to: { module: { origin: ["core", "external"] } } },
    ],
    disallow: [{ to: { module: { source: ["cloudflare:*"] } } }],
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
      { to: { file: { categories: "root-config" } } },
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
      customSourcePatterns: ["cloudflare:*"],
    },
    "import/resolver": {
      typescript: {
        alwaysTryTypes: true,
        noWarnOnMultipleProjects: true,
        project: [
          "./tsconfig.json",
          "./packages/*/tsconfig.json",
          "./apps/*/tsconfig.json",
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
