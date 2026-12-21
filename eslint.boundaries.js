import boundaries from "eslint-plugin-boundaries";

const ELEMENT_DESCRIPTORS = [
  { type: "kernel-src", pattern: "packages/kernel/src", partialMatch: false },
  { type: "kernel-test", pattern: "packages/kernel/test", partialMatch: false },
  { type: "spike-cli-src", pattern: "packages/spike-cli/src", partialMatch: false },
  { type: "spike-cli-test", pattern: "packages/spike-cli/test", partialMatch: false },
  { type: "link-cli-src", pattern: "packages/link-cli/src", partialMatch: false },
  { type: "link-cli-test", pattern: "packages/link-cli/test", partialMatch: false },
  { type: "server-src", pattern: "apps/server/src", partialMatch: false },
  { type: "server-test", pattern: "apps/server/test", partialMatch: false },
  { type: "web-src", pattern: "apps/web/src", partialMatch: false },
  { type: "web-test", pattern: "apps/web/test", partialMatch: false },
  { type: "world-data", pattern: "world-data", partialMatch: false },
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
      { to: { element: { types: ["kernel-src", "kernel-test", "world-data"] } } },
      { to: { module: { origin: "core" } } },
      { to: { module: { origin: "external", source: ["vitest", "vitest/*"] } } },
    ],
  },
  {
    from: { element: { type: "spike-cli-src" } },
    allow: [
      { to: { element: { types: ["spike-cli-src", "kernel-src", "world-data"] } } },
      { to: { module: { origin: ["core", "external"] } } },
    ],
    disallow: [{ to: { module: { source: NON_UI_FORBIDDEN_EXTERNALS } } }],
  },
  {
    from: { element: { type: "spike-cli-test" } },
    allow: [
      {
        to: {
          element: { types: ["spike-cli-src", "spike-cli-test", "kernel-src", "world-data"] },
        },
      },
      { to: { module: { origin: ["core", "external"] } } },
    ],
    disallow: [{ to: { module: { source: NON_UI_FORBIDDEN_EXTERNALS } } }],
  },
  {
    from: { element: { type: "link-cli-src" } },
    allow: [
      { to: { element: { types: ["link-cli-src", "kernel-src"] } } },
      { to: { module: { origin: ["core", "external"] } } },
    ],
    disallow: [{ to: { module: { source: NON_UI_FORBIDDEN_EXTERNALS } } }],
  },
  {
    from: { element: { type: "link-cli-test" } },
    allow: [
      { to: { element: { types: ["link-cli-src", "link-cli-test", "kernel-src"] } } },
      { to: { module: { origin: ["core", "external"] } } },
    ],
    disallow: [{ to: { module: { source: NON_UI_FORBIDDEN_EXTERNALS } } }],
  },
  {
    from: { element: { type: "server-src" } },
    allow: [
      { to: { element: { types: ["server-src", "kernel-src", "link-cli-src", "world-data"] } } },
      { to: { module: { origin: ["core", "external"] } } },
    ],
    disallow: [{ to: { module: { source: ["react", "react-*", "react/*"] } } }],
  },
  {
    from: { element: { type: "server-test" } },
    allow: [
      {
        to: {
          element: { types: ["server-src", "server-test", "kernel-src", "link-cli-src", "world-data"] },
        },
      },
      { to: { module: { origin: ["core", "external"] } } },
    ],
    disallow: [{ to: { module: { source: ["react", "react-*", "react/*"] } } }],
  },
  {
    from: { element: { type: "web-src" } },
    allow: [
      { to: { element: { types: ["web-src", "kernel-src", "world-data"] } } },
      { to: { module: { origin: "external" } } },
    ],
    disallow: [{ to: { module: { source: ["cloudflare:*"] } } }],
  },
  {
    from: { element: { type: "web-test" } },
    allow: [
      { to: { element: { types: ["web-src", "web-test", "kernel-src", "world-data"] } } },
      { to: { module: { origin: ["core", "external"] } } },
    ],
    disallow: [{ to: { module: { source: ["cloudflare:*"] } } }],
  },
  {
    from: { element: { type: "world-data" } },
    allow: [
      { to: { element: { types: ["world-data"] } } },
      { to: { module: { origin: "core" } } },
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
