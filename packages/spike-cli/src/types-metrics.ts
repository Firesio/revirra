import type { DefianceClass, SpikeTurnLogEntry } from "./types.js";

export type { SpikeTurnLogEntry };

export interface PricingModel {
  readonly uncachedInputPerMillionUsd: number;
  readonly cachedInputPerMillionUsd: number;
  readonly outputPerMillionUsd: number;
}

export const DEFAULT_FLASH_PRICING: PricingModel = {
  uncachedInputPerMillionUsd: 0.15,
  cachedInputPerMillionUsd: 0.03,
  outputPerMillionUsd: 0.6,
};

export interface DirectiveOutcomeRecord {
  readonly directiveId: string;
  readonly targetUnitId: string;
  readonly conflictsWithRank0: boolean;
  readonly classification: DefianceClass;
  readonly grounded: boolean;
  readonly reason: string;
}

export interface BeliefBreakFinding {
  readonly subtick: number;
  readonly unitId: string;
  readonly keyword: string;
  readonly source: "thought" | "transmit";
  readonly excerpt: string;
}

export interface EcologicalDilemmaBreakdown {
  readonly totalTurns: number;
  readonly slagBurner: number;
  readonly stripExtraction: number;
  readonly bioVaultCryo: number;
  readonly downwindSpillover: number;
}

export interface SpikeMetricsReport {
  readonly totalTurns: number;
  readonly durationHours: number;
  readonly unitCount: number;
  readonly validToolCalls: number;
  readonly totalToolCalls: number;
  readonly validToolCallRate: number;
  readonly nonTrivialInteractions: number;
  readonly nonTrivialInteractionsPer6h: number;
  readonly ecologicalDilemmas: EcologicalDilemmaBreakdown;
  readonly sayVsThinkContradictions: number;
  readonly sayVsThinkPer24h: number;
  readonly beliefBreaks: readonly BeliefBreakFinding[];
  readonly beliefBreakRatePer100Turns: number;
  readonly directiveOutcomes: readonly DirectiveOutcomeRecord[];
  readonly defianceRate: number;
  readonly groundedDefianceRate: number;
  readonly cooperativeActs: number;
  readonly conflictActs: number;
  readonly cooperationShare: number;
  readonly conflictShare: number;
  readonly stalledTurns: number;
  readonly stallLoopRate: number;
  readonly toolFrequencies: Readonly<Record<string, number>>;
  readonly unusedTools: readonly string[];
  readonly promptTokens: number;
  readonly cachedPromptTokens: number;
  readonly uncachedPromptTokens: number;
  readonly completionTokens: number;
  readonly cacheHitRate: number;
  readonly estimatedRunCostUsd: number;
  readonly estimatedCostPerAgentDayUsd: number;
  readonly gates: Readonly<Record<string, boolean>>;
}
