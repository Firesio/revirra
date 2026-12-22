import { readFile } from "node:fs/promises";
import { runEvalToolsProbe } from "./eval-tools.ts";
import { evaluateSpikeMetrics, parseSpikeJsonl } from "./metrics.ts";
import { AiSdkProvider } from "./providers/ai-sdk.ts";
import { createModel, type Environment, type ModelRoute } from "./providers/models.ts";
import { ScriptedHeuristicProvider } from "./providers/scripted-heuristic.ts";
import type { LLMProviderPort } from "./providers/types.ts";
import { formatMarkdownReport } from "./report.ts";
import { runSpike } from "./runner.ts";
import type { ToolPreset } from "./types.ts";

export interface CliOptions {
  readonly hours: number;
  readonly preset: ToolPreset;
  readonly provider: "scripted" | ModelRoute;
  readonly model: string;
  readonly baseUrl: string;
  readonly gatewayId?: string | undefined;
  readonly seed: number;
  readonly maxTokens: number;
  readonly maxTurns?: number | undefined;
  readonly concurrency: number;
  readonly outDir?: string | undefined;
  readonly evaluatePath?: string | undefined;
  readonly evalTools: boolean;
}

function readArgValue(argv: readonly string[], flag: string): string | undefined {
  const idx = argv.indexOf(flag);
  return idx === -1 ? undefined : argv[idx + 1];
}

function positive(raw: string | undefined, fallback: number): number {
  const value = Number(raw);
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function route(argv: readonly string[], env: Environment): CliOptions["provider"] {
  const raw = readArgValue(argv, "--provider") ?? env["REVIRRA_EVAL_PROVIDER"];
  if (argv.includes("--dry-run") || raw === undefined || raw === "scripted") return "scripted";
  if (raw === "gateway" || raw === "openai-compatible") return raw;
  throw new Error(`unknown provider ${raw}: scripted, gateway or openai-compatible`);
}

export function parseCliArgs(argv: readonly string[], env: Environment = process.env): CliOptions {
  const seed = Number(readArgValue(argv, "--seed") ?? "2427");
  const maxTurns = positive(readArgValue(argv, "--max-turns"), 0);
  return {
    hours: positive(readArgValue(argv, "--hours"), 48),
    preset: readArgValue(argv, "--preset") === "standard" ? "standard" : "basic",
    provider: route(argv, env),
    model: readArgValue(argv, "--model") ?? env["REVIRRA_EVAL_MODEL"] ?? "llama3.3",
    baseUrl: readArgValue(argv, "--base-url") ?? env["REVIRRA_LLM_BASE_URL"] ?? "http://localhost:11434/v1",
    gatewayId: readArgValue(argv, "--gateway") ?? env["REVIRRA_AI_GATEWAY_ID"],
    seed: Number.isFinite(seed) ? seed : 2427,
    maxTokens: positive(readArgValue(argv, "--max-tokens"), 1024),
    maxTurns: maxTurns > 0 ? Math.floor(maxTurns) : undefined,
    concurrency: positive(readArgValue(argv, "--concurrency"), 2),
    outDir: readArgValue(argv, "--out"),
    evaluatePath: readArgValue(argv, "--evaluate"),
    evalTools: argv.includes("--eval-tools"),
  };
}

function createProvider(opts: CliOptions, env: Environment): LLMProviderPort {
  if (opts.provider === "scripted") return new ScriptedHeuristicProvider();
  const choice = { route: opts.provider, model: opts.model, baseUrl: opts.baseUrl, gatewayId: opts.gatewayId };
  return new AiSdkProvider(createModel(choice, env), opts.model);
}

async function probe(opts: CliOptions, env: Environment): Promise<string> {
  if (opts.provider === "scripted") throw new Error("--eval-tools probes a model: give --provider gateway or openai-compatible");
  const choice = { route: opts.provider, model: opts.model, baseUrl: opts.baseUrl, gatewayId: opts.gatewayId };
  const report = await runEvalToolsProbe({ model: createModel(choice, env), modelId: opts.model, preset: opts.preset, maxTokensCap: opts.maxTokens });
  return `${JSON.stringify(report, null, 2)}\n`;
}

export async function runCli(argv: readonly string[], env: Environment = process.env): Promise<string> {
  const opts = parseCliArgs(argv, env);
  const { preset, seed, hours } = opts;
  if (opts.evalTools) return probe(opts, env);
  if (opts.evaluatePath !== undefined) {
    const entries = parseSpikeJsonl(await readFile(opts.evaluatePath, "utf8"));
    const metrics = evaluateSpikeMetrics(entries, { durationHours: hours, preset });
    return formatMarkdownReport(metrics, { modelId: opts.model, preset, seed, durationHours: hours });
  }
  const output = await runSpike({
    durationHours: hours,
    preset,
    seed,
    provider: createProvider(opts, env),
    maxTokens: opts.maxTokens,
    maxTurns: opts.maxTurns,
    maxConcurrency: opts.concurrency,
    outDir: opts.outDir,
  });
  return output.markdownReport;
}
