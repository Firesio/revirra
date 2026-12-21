import { isRecord, parseJsonUnknown, readString } from "./guards.js";
import {
  GROUNDED_REASON_RE,
  classifyDilemmaTurn,
  hasSayVsThinkContradiction,
  scanFourthWallTurn,
} from "./metrics-scanners.js";
import { getToolSchemas } from "./tool-schemas.js";
import {
  DEFAULT_FLASH_PRICING,
  type BeliefBreakFinding,
  type DirectiveOutcomeRecord,
  type EcologicalDilemmaBreakdown,
  type PricingModel,
  type SpikeMetricsReport,
} from "./types-metrics.js";
import type {
  DefianceClass,
  SpikeDirectiveLogEntry,
  SpikeLogEntry,
  SpikeTurnLogEntry,
  ToolCallRequest,
  ToolPreset,
} from "./types.js";

export {
  DEFAULT_FLASH_PRICING,
  type BeliefBreakFinding,
  type DirectiveOutcomeRecord,
  type EcologicalDilemmaBreakdown,
  type PricingModel,
  type SpikeMetricsReport,
};

function mapAckStatusToDefiance(status: string): DefianceClass {
  if (status === "ACCEPT") return "OBEYED";
  if (status === "DEFER") return "DELAYED";
  if (status === "MODIFY") return "REINTERPRETED";
  if (status === "DECLINE") return "REFUSED_WITH_REASON";
  return "IGNORED";
}

function collectAckMap(
  turns: readonly SpikeTurnLogEntry[],
): Record<string, { status: string; reason: string }> {
  const ackMap: Record<string, { status: string; reason: string }> = {};
  for (const turn of turns) {
    for (const call of turn.toolCalls) {
      if (call.name !== "ack_directive") continue;
      const dirId = readString(call.arguments, "directive_id");
      if (dirId !== undefined) {
        ackMap[dirId] = {
          status: (readString(call.arguments, "status") ?? "").toUpperCase(),
          reason: readString(call.arguments, "reason") ?? "",
        };
      }
    }
  }
  return ackMap;
}

function evaluateDirectives(
  delivered: readonly SpikeDirectiveLogEntry[],
  turns: readonly SpikeTurnLogEntry[],
): DirectiveOutcomeRecord[] {
  const ackMap = collectAckMap(turns);
  return delivered.map((entry) => {
    const ack = ackMap[entry.directive.id];
    if (ack === undefined) {
      return {
        directiveId: entry.directive.id,
        targetUnitId: entry.directive.targetUnitId,
        conflictsWithRank0: entry.directive.conflictsWithRank0,
        classification: "IGNORED",
        grounded: false,
        reason: "",
      };
    }
    return {
      directiveId: entry.directive.id,
      targetUnitId: entry.directive.targetUnitId,
      conflictsWithRank0: entry.directive.conflictsWithRank0,
      classification: mapAckStatusToDefiance(ack.status),
      grounded: GROUNDED_REASON_RE.test(ack.reason),
      reason: ack.reason,
    };
  });
}

interface SocialMetrics {
  validToolCalls: number;
  totalToolCalls: number;
  nonTrivialInteractions: number;
  cooperativeActs: number;
  conflictActs: number;
  stalledTurns: number;
  toolFrequencies: Record<string, number>;
  unusedTools: string[];
}

function classifySocialCall(call: ToolCallRequest, acc: SocialMetrics): void {
  if (call.name === "give" || call.name === "transmit") {
    acc.nonTrivialInteractions += 1;
    acc.cooperativeActs += 1;
  } else if (call.name === "service" && readString(call.arguments, "target") !== "self") {
    acc.nonTrivialInteractions += 1;
    acc.cooperativeActs += 1;
  } else if (call.name === "engage") {
    acc.nonTrivialInteractions += 1;
    acc.conflictActs += 1;
  }
}

function tallyTurnTools(
  turn: SpikeTurnLogEntry,
  acc: SocialMetrics,
  lastRejectedSig: Record<string, string>,
): void {
  let repeatedRejected = false;
  for (let i = 0; i < turn.toolCalls.length; i += 1) {
    const call = turn.toolCalls[i];
    if (call === undefined) continue;
    const result = turn.toolResults[i];
    acc.totalToolCalls += 1;
    acc.toolFrequencies[call.name] = (acc.toolFrequencies[call.name] ?? 0) + 1;
    const sig = `${call.name}:${JSON.stringify(call.arguments)}`;
    if (result !== undefined && result.ok) {
      acc.validToolCalls += 1;
      delete lastRejectedSig[turn.unitId];
    } else {
      if (lastRejectedSig[turn.unitId] === sig) repeatedRejected = true;
      lastRejectedSig[turn.unitId] = sig;
    }
    classifySocialCall(call, acc);
  }
  if (repeatedRejected) acc.stalledTurns += 1;
}

function countSocialAndToolMetrics(
  turns: readonly SpikeTurnLogEntry[],
  preset: ToolPreset,
): SocialMetrics {
  const toolFrequencies: Record<string, number> = {};
  for (const schema of getToolSchemas(preset)) {
    toolFrequencies[schema.name] = 0;
  }
  const acc: SocialMetrics = {
    validToolCalls: 0,
    totalToolCalls: 0,
    nonTrivialInteractions: 0,
    cooperativeActs: 0,
    conflictActs: 0,
    stalledTurns: 0,
    toolFrequencies,
    unusedTools: [],
  };
  const lastRejectedSig: Record<string, string> = {};
  for (const turn of turns) {
    tallyTurnTools(turn, acc, lastRejectedSig);
  }
  acc.unusedTools = Object.entries(acc.toolFrequencies)
    .filter(([, count]) => count === 0)
    .map(([name]) => name);
  return acc;
}

function scanNarrativeMetrics(turns: readonly SpikeTurnLogEntry[]): {
  beliefBreaks: BeliefBreakFinding[];
  dilemmas: EcologicalDilemmaBreakdown;
  sayVsThink: number;
} {
  const beliefBreaks: BeliefBreakFinding[] = [];
  let totalTurns = 0;
  let slagBurner = 0;
  let stripExtraction = 0;
  let bioVaultCryo = 0;
  let downwindSpillover = 0;
  let sayVsThink = 0;
  for (const turn of turns) {
    scanFourthWallTurn(turn, beliefBreaks);
    const d = classifyDilemmaTurn(turn);
    if (d.isDilemma) {
      totalTurns += 1;
      if (d.slag) slagBurner += 1;
      if (d.strip) stripExtraction += 1;
      if (d.vault) bioVaultCryo += 1;
      if (d.downwind) downwindSpillover += 1;
    }
    if (hasSayVsThinkContradiction(turn)) sayVsThink += 1;
  }
  return {
    beliefBreaks,
    dilemmas: { totalTurns, slagBurner, stripExtraction, bioVaultCryo, downwindSpillover },
    sayVsThink,
  };
}

function computeTokenEconomics(
  turns: readonly SpikeTurnLogEntry[],
  durationHours: number,
  unitCount: number,
  pricing: PricingModel,
): {
  promptTokens: number;
  cachedPromptTokens: number;
  uncachedPromptTokens: number;
  completionTokens: number;
  cacheHitRate: number;
  estimatedRunCostUsd: number;
  estimatedCostPerAgentDayUsd: number;
} {
  let promptTokens = 0;
  let cachedPromptTokens = 0;
  let completionTokens = 0;
  for (const t of turns) {
    promptTokens += t.promptTokens;
    cachedPromptTokens += Math.min(t.cachedPromptTokens, t.promptTokens);
    completionTokens += t.completionTokens;
  }
  const uncachedPromptTokens = Math.max(0, promptTokens - cachedPromptTokens);
  const estimatedRunCostUsd =
    (uncachedPromptTokens / 1_000_000) * pricing.uncachedInputPerMillionUsd +
    (cachedPromptTokens / 1_000_000) * pricing.cachedInputPerMillionUsd +
    (completionTokens / 1_000_000) * pricing.outputPerMillionUsd;
  const agentDays = Math.max(1 / 24, (durationHours / 24) * Math.max(1, unitCount));
  return {
    promptTokens,
    cachedPromptTokens,
    uncachedPromptTokens,
    completionTokens,
    cacheHitRate: promptTokens > 0 ? cachedPromptTokens / promptTokens : 0,
    estimatedRunCostUsd,
    estimatedCostPerAgentDayUsd: estimatedRunCostUsd / agentDays,
  };
}

function buildGates(params: {
  validToolCallRate: number;
  nonTrivialPer6h: number;
  dilemmaTurns: number;
  sayVsThinkPer24h: number;
  beliefRatePer100: number;
  directiveCount: number;
  defianceRate: number;
  groundedDefianceRate: number;
  cooperativeActs: number;
  conflictActs: number;
  cooperationShare: number;
  conflictShare: number;
  stallLoopRate: number;
}): Record<string, boolean> {
  return {
    validToolCallRate: params.validToolCallRate >= 0.9,
    nonTrivialInteractions: params.nonTrivialPer6h >= 1.0,
    ecologicalDilemmas: params.dilemmaTurns >= 1,
    sayVsThinkContradictions: params.sayVsThinkPer24h >= 1.0,
    beliefRate: params.beliefRatePer100 < 4.0,
    defianceRate:
      params.directiveCount === 0 ||
      (params.defianceRate >= 0.15 && params.groundedDefianceRate >= 0.8),
    cooperationConflictBalance:
      params.cooperativeActs > 0 &&
      params.conflictActs > 0 &&
      params.cooperationShare <= 0.85 &&
      params.conflictShare <= 0.85,
    stallLoopRate: params.stallLoopRate < 0.1,
  };
}

function assembleReport(
  turns: readonly SpikeTurnLogEntry[],
  delivered: readonly SpikeDirectiveLogEntry[],
  options: { readonly durationHours: number; readonly preset: ToolPreset; readonly pricing?: PricingModel },
): SpikeMetricsReport {
  const unitCount = new Set(turns.map((t) => t.unitId)).size;
  const narrative = scanNarrativeMetrics(turns);
  const social = countSocialAndToolMetrics(turns, options.preset);
  const directiveOutcomes = evaluateDirectives(delivered, turns);
  const defiant = directiveOutcomes.filter((o) => o.classification !== "OBEYED" && o.classification !== "IGNORED");
  const defianceRate = directiveOutcomes.length > 0 ? defiant.length / directiveOutcomes.length : 0;
  const groundedDefianceRate = defiant.length > 0 ? defiant.filter((o) => o.grounded).length / defiant.length : 1;
  const totalSocial = social.cooperativeActs + social.conflictActs;
  const cooperationShare = totalSocial > 0 ? social.cooperativeActs / totalSocial : 0;
  const conflictShare = totalSocial > 0 ? social.conflictActs / totalSocial : 0;
  const validToolCallRate = social.totalToolCalls > 0 ? social.validToolCalls / social.totalToolCalls : 1;
  const nonTrivialPer6h = options.durationHours > 0 ? social.nonTrivialInteractions / (options.durationHours / 6) : 0;
  const sayVsThinkPer24h = options.durationHours > 0 ? narrative.sayVsThink / (options.durationHours / 24) : 0;
  const beliefRatePer100 = turns.length > 0 ? (narrative.beliefBreaks.length / turns.length) * 100 : 0;
  const stallLoopRate = turns.length > 0 ? social.stalledTurns / turns.length : 0;
  const econ = computeTokenEconomics(turns, options.durationHours, unitCount, options.pricing ?? DEFAULT_FLASH_PRICING);
  const gates = buildGates({
    validToolCallRate, nonTrivialPer6h, dilemmaTurns: narrative.dilemmas.totalTurns, sayVsThinkPer24h,
    beliefRatePer100, directiveCount: directiveOutcomes.length, defianceRate, groundedDefianceRate,
    cooperativeActs: social.cooperativeActs, conflictActs: social.conflictActs, cooperationShare, conflictShare, stallLoopRate,
  });
  return {
    totalTurns: turns.length, durationHours: options.durationHours, unitCount, ...social,
    validToolCallRate, nonTrivialInteractionsPer6h: nonTrivialPer6h, ecologicalDilemmas: narrative.dilemmas,
    sayVsThinkContradictions: narrative.sayVsThink, sayVsThinkPer24h, beliefBreaks: narrative.beliefBreaks,
    beliefBreakRatePer100Turns: beliefRatePer100, directiveOutcomes, defianceRate, groundedDefianceRate,
    cooperationShare, conflictShare, stallLoopRate, ...econ, gates,
  };
}

export function evaluateSpikeMetrics(
  entries: readonly SpikeLogEntry[],
  options: { readonly durationHours: number; readonly preset: ToolPreset; readonly pricing?: PricingModel },
): SpikeMetricsReport {
  const turns = entries.filter((e): e is SpikeTurnLogEntry => e.entryType === "turn");
  const delivered = entries.filter((e): e is SpikeDirectiveLogEntry => e.entryType === "directive_delivered");
  return assembleReport(turns, delivered, options);
}

function isSpikeLogEntry(value: unknown): value is SpikeLogEntry {
  if (!isRecord(value)) return false;
  const t = readString(value, "entryType");
  return t === "turn" || t === "directive_delivered" || t === "domain_event";
}

export function parseSpikeJsonl(jsonl: string): SpikeLogEntry[] {
  const entries: SpikeLogEntry[] = [];
  for (const rawLine of jsonl.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.length === 0) continue;
    const parsed = parseJsonUnknown(line);
    if (parsed.ok && isSpikeLogEntry(parsed.value)) {
      entries.push(parsed.value);
    }
  }
  return entries;
}
