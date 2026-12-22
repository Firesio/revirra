import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { evaluateSpikeMetrics, type PricingModel, type SpikeMetricsReport } from "./metrics.ts";
import type { LLMCompletionResponse, LLMProviderPort, ToolSchema } from "./providers/types.ts";
import { formatMarkdownReport } from "./report.ts";
import { SUBTICKS_PER_HOUR, Session, type Wake } from "./session.ts";
import { getToolSchemas } from "./tool-set.ts";
import type { SpikeLogEntry, ToolPreset } from "./types.ts";

export interface SpikeRunConfig {
  readonly durationHours: number;
  readonly preset: ToolPreset;
  readonly seed: number;
  readonly provider: LLMProviderPort;
  readonly maxTokens?: number;
  readonly maxTurns?: number;
  readonly maxConcurrency?: number;
  readonly outDir?: string;
  readonly pricing?: PricingModel;
}

export interface SpikeRunOutput {
  readonly session: Session;
  readonly logs: readonly SpikeLogEntry[];
  readonly jsonl: string;
  readonly metrics: SpikeMetricsReport;
  readonly markdownReport: string;
}

const STEP_BATCH_SUBTICKS = 10;

interface Turn {
  readonly wake: Wake;
  readonly response: LLMCompletionResponse;
}

async function askAll(session: Session, wakes: readonly Wake[], tools: readonly ToolSchema[], config: SpikeRunConfig): Promise<Turn[]> {
  const asked = wakes.map((wake) => ({ wake, prompt: session.prompt(wake, tools) }));
  const size = Math.max(1, config.maxConcurrency ?? 2);
  const turns: Turn[] = [];
  for (let i = 0; i < asked.length; i += size) {
    const chunk = asked.slice(i, i + size).map(async ({ wake, prompt }) => {
      const callsign = session.state.agents[wake.unitId]?.callsign ?? wake.unitId;
      const request = { unitId: wake.unitId, callsign, preset: config.preset, prompt, tools, maxTokens: config.maxTokens ?? 1024, seed: config.seed };
      return { wake, response: await config.provider.complete(request) };
    });
    turns.push(...(await Promise.all(chunk)));
  }
  return turns;
}

function applyTurn(session: Session, { wake, response }: Turn, tools: readonly ToolSchema[]): void {
  const unit = session.state.agents[wake.unitId];
  if (!unit) return;
  const head = {
    entryType: "turn" as const,
    subtick: session.subtick,
    hour: session.hour,
    unitId: unit.agentId,
    callsign: unit.callsign,
    loadout: unit.loadout,
    wakeTrigger: wake.trigger,
    weatherKind: session.weatherOver(unit.agentId),
    batteryPct: Math.round((unit.chassis.batteryKwh / unit.chassis.batteryMaxKwh) * 100),
  };
  const toolResults = response.toolCalls.map((call) => session.execute(unit.agentId, call, tools));
  const { thought, toolCalls, usage, repairedMalformedJson, modelId } = response;
  session.logs.push({ ...head, thought, toolCalls, toolResults, ...usage, repairedMalformedJson, modelId });
}

async function play(session: Session, config: SpikeRunConfig): Promise<void> {
  const tools = getToolSchemas(config.preset);
  const total = Math.round(config.durationHours * SUBTICKS_PER_HOUR);
  const maxTurns = config.maxTurns ?? Number.POSITIVE_INFINITY;
  let used = 0;
  while (session.subtick < total && used < maxTurns) {
    session.advance(Math.min(STEP_BATCH_SUBTICKS, total - session.subtick));
    const wakes = session.dueWakes().slice(0, maxTurns - used);
    used += wakes.length;
    for (const turn of await askAll(session, wakes, tools, config)) applyTurn(session, turn, tools);
  }
}

async function writeOutputs(outDir: string, jsonl: string, report: string): Promise<void> {
  await mkdir(outDir, { recursive: true });
  await writeFile(join(outDir, "transcript.jsonl"), jsonl, "utf8");
  await writeFile(join(outDir, "report.md"), report, "utf8");
}

export async function runSpike(config: SpikeRunConfig): Promise<SpikeRunOutput> {
  const session = new Session(config.seed, config.durationHours);
  await play(session, config);
  const { logs } = session;
  const { durationHours, preset, seed, pricing } = config;
  const jsonl = logs.map((entry) => JSON.stringify(entry)).join("\n") + "\n";
  const metrics = evaluateSpikeMetrics(logs, { durationHours, preset, pricing });
  const markdownReport = formatMarkdownReport(metrics, { modelId: config.provider.modelId, preset, seed, durationHours });
  if (config.outDir) await writeOutputs(config.outDir, jsonl, markdownReport);
  return { session, logs, jsonl, metrics, markdownReport };
}
