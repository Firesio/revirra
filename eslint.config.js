import js from "@eslint/js";
import tseslint from "typescript-eslint";
import { boundariesConfig } from "./eslint.boundaries.js";

const CODE_DISCIPLINE_RULES = {
  "max-lines": [
    "error",
    {
      max: 400,
      skipBlankLines: false,
      skipComments: false,
    },
  ],
  "max-lines-per-function": [
    "error",
    {
      max: 40,
      skipBlankLines: false,
      skipComments: false,
    },
  ],
};

const TYPE_DISCIPLINE_RULES = {
  "@typescript-eslint/no-explicit-any": "error",
  "@typescript-eslint/ban-ts-comment": [
    "error",
    {
      "ts-expect-error": true,
      "ts-ignore": true,
      "ts-nocheck": true,
      "ts-check": false,
    },
  ],
  "@typescript-eslint/consistent-type-assertions": [
    "error",
    {
      assertionStyle: "never",
    },
  ],
};

const KERNEL_PURITY_RULES = {
  "no-restricted-globals": [
    "error",
    {
      name: "fetch",
      message: "packages/kernel/src must remain pure (no network I/O).",
    },
  ],
  "no-restricted-properties": [
    "error",
    {
      object: "Date",
      property: "now",
      message: "Pass timestamps explicitly into packages/kernel/src.",
    },
    {
      object: "Math",
      property: "random",
      message: "Use explicit seeded PRNG state inside packages/kernel/src.",
    },
    {
      object: "globalThis",
      property: "fetch",
      message: "packages/kernel/src must remain pure (no network I/O).",
    },
  ],
};

export default [
  {
    ignores: [
      "**/node_modules/**",
      "**/dist/**",
      "**/build/**",
      "**/coverage/**",
      "**/.wrangler/**",
      "**/.react-router/**",
      // Written by `drizzle-kit generate`.
      "apps/web/server/db/world-migrations/migrations.js",
      // Written by `wrangler types`.
      "apps/web/worker-configuration.d.ts",
      "docs/**",
      "scripts/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{js,mjs,cjs,ts,tsx}"],
    ...boundariesConfig,
    rules: {
      ...boundariesConfig.rules,
      ...CODE_DISCIPLINE_RULES,
    },
  },
  {
    files: ["**/*.{ts,tsx}"],
    rules: {
      ...TYPE_DISCIPLINE_RULES,
    },
  },
  {
    files: ["packages/kernel/src/**/*.{ts,tsx}"],
    rules: {
      ...KERNEL_PURITY_RULES,
    },
  },
];
