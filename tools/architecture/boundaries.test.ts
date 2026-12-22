import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";
import { afterAll, beforeAll, expect, test } from "vitest";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const PROBE_FILES = [
  {
    rel: "packages/kernel/src/__boundary_probe__/helper.ts",
    content: "export const probeValue = 1;\n",
  },
  {
    rel: "apps/web/server/__boundary_probe__/entry.ts",
    content: "export const serverProbe = 1;\n",
  },
  {
    rel: "apps/web/server/ai/__boundary_probe__/entry.ts",
    content: "export const aiProbe = 1;\n",
  },
  {
    rel: "apps/web/app/game/__boundary_probe__/entry.ts",
    content: "export const webProbe = 1;\n",
  },
  {
    rel: "packages/evals/src/__boundary_probe__/entry.ts",
    content: "export const evalsProbe = 1;\n",
  },
  {
    rel: "packages/catalogue/src/__boundary_probe__/entry.ts",
    content: "export const catalogueProbe = 1;\n",
  },
  {
    rel: "packages/contract/src/__boundary_probe__/entry.ts",
    content: "export const contractProbe = 1;\n",
  },
] as const;

const createdDirs: string[] = [];
const eslint = new ESLint({ cwd: REPO_ROOT });

function ensureDirTracked(dirPath: string): void {
  const missing: string[] = [];
  let cursor = dirPath;
  while (!existsSync(cursor) && cursor !== REPO_ROOT) {
    missing.push(cursor);
    cursor = path.dirname(cursor);
  }
  mkdirSync(dirPath, { recursive: true });
  for (const dir of missing.reverse()) {
    createdDirs.push(dir);
  }
}

async function lintVirtual(relPath: string, code: string) {
  const filePath = path.join(REPO_ROOT, relPath);
  const results = await eslint.lintText(code, { filePath });
  const first = results[0];
  return first ? first.messages : [];
}

beforeAll(() => {
  for (const probe of PROBE_FILES) {
    const absPath = path.join(REPO_ROOT, probe.rel);
    ensureDirTracked(path.dirname(absPath));
    writeFileSync(absPath, probe.content, "utf8");
  }
});

afterAll(() => {
  for (const probe of PROBE_FILES) {
    rmSync(path.join(REPO_ROOT, probe.rel), { force: true });
  }
  for (const dir of [...createdDirs].reverse()) {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("allows packages/kernel/src to import sibling kernel modules via TS resolver", async () => {
  const bareImport = await lintVirtual(
    "packages/kernel/src/__boundary_probe__/consumer.ts",
    'import { probeValue } from "./helper";\nexport const doubled = probeValue * 2;\n',
  );
  const esmJsImport = await lintVirtual(
    "packages/kernel/src/__boundary_probe__/consumer-esm.ts",
    'import { probeValue } from "./helper.js";\nexport const tripled = probeValue * 3;\n',
  );
  expect(bareImport).toEqual([]);
  expect(esmJsImport).toEqual([]);
});

test("allows packages/evals/src to import the kernel, the catalogue and the server", async () => {
  const messages = await lintVirtual(
    "packages/evals/src/__boundary_probe__/consumer.ts",
    [
      'import { probeValue } from "../../../kernel/src/__boundary_probe__/helper";',
      'import { catalogueProbe } from "../../../catalogue/src/__boundary_probe__/entry";',
      'import { serverProbe } from "../../../../apps/web/server/__boundary_probe__/entry";',
      "export const x = probeValue + catalogueProbe + serverProbe;",
      "",
    ].join("\n"),
  );
  expect(messages).toEqual([]);
});

test("lets the catalogue import only itself and zod", async () => {
  const zod = await lintVirtual(
    "packages/catalogue/src/__boundary_probe__/good.ts",
    'import * as z from "zod/mini";\nexport const ref = z;\n',
  );
  const kernel = await lintVirtual(
    "packages/catalogue/src/__boundary_probe__/bad.ts",
    'import { probeValue } from "../../../kernel/src/__boundary_probe__/helper";\nexport const x = probeValue;\n',
  );
  expect(zod).toEqual([]);
  expect(kernel.some((m) => m.ruleId === "boundaries/dependencies")).toBe(true);
});

test("lets the contract import only itself and zod, and both sides of the wire import it", async () => {
  const entry = "packages/contract/src/__boundary_probe__/entry";
  const zod = await lintVirtual("packages/contract/src/__boundary_probe__/good.ts", 'import * as z from "zod/mini";\nexport const ref = z;\n');
  expect(zod).toEqual([]);
  for (const [file, specifier] of [["apps/web/app/game/__boundary_probe__/c.ts", `../../../../../${entry}`], ["apps/web/server/__boundary_probe__/c.ts", `../../../../${entry}`]]) {
    expect(await lintVirtual(file ?? "", `import * as target from "${specifier ?? ""}";\nexport const ref = target;\n`), file).toEqual([]);
  }
  for (const specifier of ["../../../kernel/src/__boundary_probe__/helper", "node:fs", "react"]) {
    const messages = await lintVirtual("packages/contract/src/__boundary_probe__/bad.ts", `import * as target from "${specifier}";\nexport const ref = target;\n`);
    expect(messages.map((m) => m.ruleId), specifier).toContain("boundaries/dependencies");
  }
});

test("blocks packages/kernel/src from importing the server, the game, the catalogue and packages/evals", async () => {
  const cases = [
    {
      specifier: "../../../../apps/web/server/__boundary_probe__/entry",
      targetType: "server",
    },
    {
      specifier: "../../../../apps/web/app/game/__boundary_probe__/entry",
      targetType: "game",
    },
    {
      specifier: "../../../evals/src/__boundary_probe__/entry",
      targetType: "evals-src",
    },
    {
      specifier: "../../../catalogue/src/__boundary_probe__/entry",
      targetType: "catalogue-src",
    },
  ] as const;

  for (const entry of cases) {
    const messages = await lintVirtual(
      "packages/kernel/src/__boundary_probe__/bad-local.ts",
      `import * as target from "${entry.specifier}";\nexport const ref = target;\n`,
    );
    const err = messages.find((m) => m.ruleId === "boundaries/dependencies");
    expect(err?.message).toContain(entry.targetType);
  }
});

test("blocks packages/kernel/src from importing cloudflare:*, node:*, and react", async () => {
  const forbiddenSources = ["cloudflare:workers", "node:fs", "react"] as const;
  for (const source of forbiddenSources) {
    const messages = await lintVirtual(
      "packages/kernel/src/__boundary_probe__/bad-ext.ts",
      `import mod from "${source}";\nexport const ref = mod;\n`,
    );
    const err = messages.find((m) => m.ruleId === "boundaries/dependencies");
    expect(err?.message).toContain(source);
  }
});

test("blocks cross-runtime leakage between the server and the game", async () => {
  const cases = [
    ["apps/web/server/__boundary_probe__/bad-react.ts", "react"],
    ["apps/web/app/game/__boundary_probe__/bad-cf.ts", "cloudflare:workers"],
    ["apps/web/app/game/__boundary_probe__/bad-node.ts", "node:fs"],
    ["apps/web/app/game/__boundary_probe__/bad-server.ts", "../../../server/__boundary_probe__/entry"],
    ["apps/web/app/routes/__boundary_probe__/bad-server.ts", "../../../server/__boundary_probe__/entry"],
    ["apps/web/server/__boundary_probe__/bad-game.ts", "../../app/game/__boundary_probe__/entry"],
  ] as const;

  for (const [file, specifier] of cases) {
    const messages = await lintVirtual(file, `import * as target from "${specifier}";\nexport const ref = target;\n`);
    expect(messages.map((m) => m.ruleId), file).toContain("boundaries/dependencies");
  }
});

test("keeps the AI base out of the world, MCP, the kernel and the pages", async () => {
  const blocked = [
    ["apps/web/server/world/__boundary_probe__/bad-ai.ts", "../../ai/__boundary_probe__/entry"],
    ["apps/web/server/mcp/__boundary_probe__/bad-ai.ts", "../../ai/__boundary_probe__/entry"],
    ["apps/web/app/routes/__boundary_probe__/bad-ai.ts", "../../../server/ai/__boundary_probe__/entry"],
    ["apps/web/app/game/__boundary_probe__/bad-ai.ts", "../../../server/ai/__boundary_probe__/entry"],
    ["packages/kernel/src/__boundary_probe__/bad-ai.ts", "../../../../apps/web/server/ai/__boundary_probe__/entry"],
  ] as const;

  for (const [file, specifier] of blocked) {
    const messages = await lintVirtual(file, `import * as target from "${specifier}";\nexport const ref = target;\n`);
    expect(messages.map((m) => m.ruleId), file).toContain("boundaries/dependencies");
  }
  const elsewhere = await lintVirtual(
    "apps/web/server/__boundary_probe__/good-ai.ts",
    'import { aiProbe } from "../ai/__boundary_probe__/entry";\nexport const x = aiProbe;\n',
  );
  expect(elsewhere).toEqual([]);
});

test("flags files outside declared architecture via boundaries/no-unknown-files", async () => {
  const messages = await lintVirtual(
    "untracked-layer/rogue.ts",
    "export const rogue = 1;\n",
  );
  const unknownError = messages.find((m) => m.ruleId === "boundaries/no-unknown-files");
  expect(unknownError).toBeDefined();
});

test("enforces kernel purity, type discipline, and function length limits", async () => {
  const longBody = Array.from({ length: 42 }, (_, i) => `  const v${i} = ${i};`).join("\n");
  const badKernel = await lintVirtual(
    "packages/kernel/src/__boundary_probe__/impure.ts",
    [
      "export const t = Date.now();",
      "export const r = Math.random();",
      "export const f = fetch;",
      "export const badAny: any = 1;",
      "export const badCast = t as number;",
      "// @ts-expect-error",
      "export const ignored = 2;",
      `export function tooLong(): number {\n${longBody}\n  return v0;\n}`,
    ].join("\n"),
  );
  const ruleIds = new Set(badKernel.map((m) => m.ruleId));
  expect(ruleIds.has("no-restricted-properties")).toBe(true);
  expect(ruleIds.has("no-restricted-globals")).toBe(true);
  expect(ruleIds.has("@typescript-eslint/no-explicit-any")).toBe(true);
  expect(ruleIds.has("@typescript-eslint/consistent-type-assertions")).toBe(true);
  expect(ruleIds.has("@typescript-eslint/ban-ts-comment")).toBe(true);
  expect(ruleIds.has("max-lines-per-function")).toBe(true);
});

test("allows `as const` assertions while disallowing other `as` casts", async () => {
  const goodConst = await lintVirtual(
    "packages/kernel/src/__boundary_probe__/good-const.ts",
    'export const MODES = ["basic", "standard"] as const;\n',
  );
  expect(goodConst).toEqual([]);
});
