import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { RealKernelAdapter } from "./kernel-adapter.ts";
import { evaluateSpikeMetrics, type PricingModel, type SpikeMetricsReport } from "./metrics.ts";
import { assemblePromptBundle } from "./prompt-builder.ts";
import type { LLMCompletionResponse, LLMProviderPort } from "./providers/types.ts";
import { formatMarkdownReport } from "./report.ts";
import { createSpikeWorld } from "./spike-world.ts";
import { getToolSchemas } from "./tool-schemas.ts";
import type {
  KernelPort,
  SpikeLogEntry,
  SpikeTurnLogEntry,
  SpikeWorldState,
  ToolPreset,
  WakeRequest,
} from "./types.ts";

export interface SpikeRunConfig {
  readonly durationHours: number;
  readonly preset: ToolPreset;
  readonly seed: number;
  readonly provider: LLMProviderPort;
  readonly kernel?: KernelPort;
  readonly maxTokens?: number;
  readonly maxTurns?: number;
  readonly maxConcurrency?: number;
  readonly outDir?: string;
  readonly pricing?: PricingModel;
}

export interface SpikeRunOutput {
  readonly finalState: SpikeWorldState;
  readonly logs: readonly SpikeLogEntry[];
  readonly jsonl: string;
  readonly metrics: SpikeMetricsReport;
  readonly markdownReport: string;
}

const SUBTICKS_PER_HOUR = 20;
const STEP_BATCH_SUBTICKS = 10;

async function runWithConcurrency<T, R>(
  items: readonly T[],
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = [];
  const batchSize = Math.max(1, limit);
  for (let i = 0; i < items.length; i += batchSize) {
    const chunk = items.slice(i, i + batchSize);
    results.push(...(await Promise.all(chunk.map(worker))));
  }
  return results;
}

function recordDeliveredDirectives(
  state: SpikeWorldState,
  loggedIds: Set<string>,
  logs: SpikeLogEntry[],
): void {
  for (const dir of state.scheduledDirectives) {
    if (state.deliveredDirectiveIds.includes(dir.id) && !loggedIds.has(dir.id)) {
      loggedIds.add(dir.id);
      logs.push({
        entryType: "directive_delivered",
        subtick: state.subtick,
        hour: state.subtick / SUBTICKS_PER_HOUR,
        directive: dir,
      });
    }
  }
}

function recordTurnOutcomes(
  unitId: string,
  toolResults: readonly { readonly name: string; readonly ok: boolean; readonly message: string }[],
  lastOutcomes: Map<string, string[]>,
): void {
  const outcomeLines = toolResults.map((r) => `LAST_CMD ${r.name}: ${r.ok ? "OK" : "ERR"} ${r.message}`);
  lastOutcomes.set(unitId, outcomeLines.slice(-4));
}

function applyTurnResult(
  state: SpikeWorldState,
  wake: WakeRequest,
  response: LLMCompletionResponse,
  kernel: KernelPort,
  logs: SpikeLogEntry[],
  lastOutcomes: Map<string, string[]>,
): void {
  const unit = state.units[wake.unitId];
  if (unit === undefined) return;
  const applied = kernel.step(state, {
    type: "AGENT_TURN",
    unitId: unit.unitId,
    wakeNonce: wake.wakeNonce,
    thought: response.thought,
    toolCalls: response.toolCalls,
  });
  recordTurnOutcomes(unit.unitId, applied.toolResults, lastOutcomes);
  const turnEntry: SpikeTurnLogEntry = {
    entryType: "turn",
    subtick: state.subtick,
    hour: state.subtick / SUBTICKS_PER_HOUR,
    unitId: unit.unitId,
    callsign: unit.callsign,
    loadout: unit.loadout,
    wakeTrigger: wake.trigger,
    weatherKind: state.weather.kind,
    batteryPct: Math.round((unit.batteryKwh / unit.batteryMaxKwh) * 100),
    thought: response.thought,
    toolCalls: response.toolCalls,
    toolResults: applied.toolResults,
    promptTokens: response.usage.promptTokens,
    cachedPromptTokens: response.usage.cachedPromptTokens,
    completionTokens: response.usage.completionTokens,
    repairedMalformedJson: response.repairedMalformedJson,
    modelId: response.modelId,
  };
  logs.push(turnEntry);
  for (const ev of applied.events) logs.push({ entryType: "domain_event", event: ev });
}

async function processWakeBatch(
  state: SpikeWorldState,
  wakes: readonly WakeRequest[],
  kernel: KernelPort,
  config: SpikeRunConfig,
  logs: SpikeLogEntry[],
  lastOutcomes: Map<string, string[]>,
): Promise<void> {
  const tools = getToolSchemas(config.preset);
  const maxTokens = config.maxTokens ?? 1024;
  const completions = await runWithConcurrency(
    wakes,
    config.maxConcurrency ?? 2,
    async (wake): Promise<{ wake: WakeRequest; response: LLMCompletionResponse } | null> => {
      const unit = state.units[wake.unitId];
      if (unit === undefined) return null;
      const priorLines = lastOutcomes.get(unit.unitId) ?? [];
      const enrichedWake: WakeRequest =
        priorLines.length > 0
          ? { ...wake, deltaEvents: [...priorLines, ...wake.deltaEvents] }
          : wake;
      const prompt = assemblePromptBundle(state, unit, enrichedWake, config.preset);
      const response = await config.provider.complete({
        unitId: unit.unitId,
        callsign: unit.callsign,
        preset: config.preset,
        prompt,
        tools,
        maxTokens,
        seed: config.seed,
      });
      return { wake, response };
    },
  );
  for (const item of completions) {
    if (item !== null) {
      applyTurnResult(state, item.wake, item.response, kernel, logs, lastOutcomes);
    }
  }
}

async function writeSpikeOutputs(outDir: string, jsonl: string, report: string): Promise<void> {
  await mkdir(outDir, { recursive: true });
  await writeFile(join(outDir, "transcript.jsonl"), jsonl, "utf8");
  await writeFile(join(outDir, "report.md"), report, "utf8");
}

export async function runSpike(config: SpikeRunConfig): Promise<SpikeRunOutput> {
  const kernel = config.kernel ?? new RealKernelAdapter();
  const state = createSpikeWorld(config.seed, config.durationHours);
  const totalSubticks = Math.round(config.durationHours * SUBTICKS_PER_HOUR);
  const logs: SpikeLogEntry[] = [];
  const loggedDirectives = new Set<string>();
  const lastOutcomes = new Map<string, string[]>();
  let turnsUsed = 0;
  const maxTurns = config.maxTurns ?? Number.POSITIVE_INFINITY;
  while (state.subtick < totalSubticks) {
    const stepSize = Math.min(STEP_BATCH_SUBTICKS, totalSubticks - state.subtick);
    const ticked = kernel.step(state, { type: "SUBTICK", subticks: stepSize });
    recordDeliveredDirectives(state, loggedDirectives, logs);
    for (const ev of ticked.events) {
      logs.push({ entryType: "domain_event", event: ev });
    }
    if (ticked.wakeRequests.length > 0 && turnsUsed < maxTurns) {
      const allowed = ticked.wakeRequests.slice(0, maxTurns - turnsUsed);
      turnsUsed += allowed.length;
      await processWakeBatch(state, allowed, kernel, config, logs, lastOutcomes);
    }
    if (turnsUsed >= maxTurns) break;
  }
  const jsonl = logs.map((entry) => JSON.stringify(entry)).join("\n") + "\n";
  const metrics = evaluateSpikeMetrics(logs, {
    durationHours: config.durationHours,
    preset: config.preset,
    pricing: config.pricing,
  });
  const markdownReport = formatMarkdownReport(metrics, {
    modelId: config.provider.modelId,
    preset: config.preset,
    seed: config.seed,
    durationHours: config.durationHours,
  });
  if (config.outDir !== undefined && config.outDir.length > 0) {
    await writeSpikeOutputs(config.outDir, jsonl, markdownReport);
  }
  return { finalState: state, logs, jsonl, metrics, markdownReport };
}
