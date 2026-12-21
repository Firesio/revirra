import { readFile } from "node:fs/promises";
import { evaluateSpikeMetrics, parseSpikeJsonl } from "./metrics.ts";
import { OpenAICompatProvider } from "./providers/openai-compat.ts";
import { ScriptedHeuristicProvider } from "./providers/scripted-heuristic.ts";
import type { LLMProviderPort } from "./providers/types.ts";
import { formatMarkdownReport } from "./report.ts";
import { runSpike } from "./runner.ts";
import type { ToolPreset } from "./types.ts";

export interface CliOptions {
  readonly hours: number;
  readonly preset: ToolPreset;
  readonly provider: "scripted" | "openai";
  readonly model: string;
  readonly baseUrl: string;
  readonly apiKey?: string;
  readonly seed: number;
  readonly maxTokens: number;
  readonly maxTurns?: number;
  readonly concurrency: number;
  readonly outDir?: string;
  readonly evaluatePath?: string;
  readonly dryRun: boolean;
}

function readArgValue(argv: readonly string[], flag: string): string | undefined {
  const idx = argv.indexOf(flag);
  if (idx === -1 || idx + 1 >= argv.length) {
    return undefined;
  }
  return argv[idx + 1];
}

export function parseCliArgs(argv: readonly string[]): CliOptions {
  const presetArg = readArgValue(argv, "--preset");
  const preset: ToolPreset = presetArg === "standard" ? "standard" : "basic";
  const dryRun = argv.includes("--dry-run");
  const providerArg = readArgValue(argv, "--provider");
  const provider: "scripted" | "openai" =
    !dryRun && providerArg === "openai" ? "openai" : "scripted";
  const hours = Number(readArgValue(argv, "--hours") ?? "48");
  const seed = Number(readArgValue(argv, "--seed") ?? "2427");
  const maxTokens = Number(readArgValue(argv, "--max-tokens") ?? "1024");
  const maxTurnsRaw = readArgValue(argv, "--max-turns");
  const maxTurnsNum = maxTurnsRaw !== undefined ? Number(maxTurnsRaw) : undefined;
  const maxTurns = maxTurnsNum !== undefined && Number.isFinite(maxTurnsNum) && maxTurnsNum > 0 ? Math.floor(maxTurnsNum) : undefined;
  const concurrency = Number(readArgValue(argv, "--concurrency") ?? "2");
  return {
    hours: Number.isFinite(hours) && hours > 0 ? hours : 48,
    preset,
    provider,
    model: readArgValue(argv, "--model") ?? "llama-3.3-70b-instruct-fp8-fast",
    baseUrl: readArgValue(argv, "--base-url") ?? "http://localhost:11434/v1",
    apiKey: readArgValue(argv, "--api-key") ?? process.env["REVIRRA_LLM_API_KEY"],
    seed: Number.isFinite(seed) ? seed : 2427,
    maxTokens: Number.isFinite(maxTokens) && maxTokens > 0 ? maxTokens : 1024,
    maxTurns,
    concurrency: Number.isFinite(concurrency) && concurrency > 0 ? concurrency : 2,
    outDir: readArgValue(argv, "--out"),
    evaluatePath: readArgValue(argv, "--evaluate"),
    dryRun,
  };
}

function createProvider(opts: CliOptions): LLMProviderPort {
  if (opts.provider === "openai") {
    return new OpenAICompatProvider({
      baseUrl: opts.baseUrl,
      modelId: opts.model,
      apiKey: opts.apiKey,
      maxTokensCap: opts.maxTokens,
      cloudflareDisableLog: true,
    });
  }
  return new ScriptedHeuristicProvider();
}

export async function runCli(argv: readonly string[]): Promise<string> {
  const opts = parseCliArgs(argv);
  if (opts.evaluatePath !== undefined) {
    const raw = await readFile(opts.evaluatePath, "utf8");
    const entries = parseSpikeJsonl(raw);
    const metrics = evaluateSpikeMetrics(entries, {
      durationHours: opts.hours,
      preset: opts.preset,
    });
    return formatMarkdownReport(metrics, {
      modelId: opts.model,
      preset: opts.preset,
      seed: opts.seed,
      durationHours: opts.hours,
    });
  }
  const output = await runSpike({
    durationHours: opts.hours,
    preset: opts.preset,
    seed: opts.seed,
    provider: createProvider(opts),
    maxTokens: opts.maxTokens,
    maxTurns: opts.maxTurns,
    maxConcurrency: opts.concurrency,
    outDir: opts.outDir,
  });
  return output.markdownReport;
}

const isDirectExec =
  process.argv[1] !== undefined &&
  (process.argv[1].endsWith("/cli.ts") || process.argv[1].endsWith("/cli.js"));

if (isDirectExec) {
  runCli(process.argv.slice(2))
    .then((report) => {
      process.stdout.write(report);
    })
    .catch((err: unknown) => {
      process.stderr.write(`Spike CLI error: ${String(err)}\n`);
      process.exitCode = 1;
    });
}
