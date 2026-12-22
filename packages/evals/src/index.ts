export { parseCliArgs, runCli, type CliOptions } from "./cli.ts";
export { runEvalToolsProbe, type EvalToolStatus, type EvalToolsConfig, type EvalToolsReport } from "./eval-tools.ts";
export {
  DEFAULT_FLASH_PRICING,
  evaluateSpikeMetrics,
  parseSpikeJsonl,
  type BeliefBreakFinding,
  type DirectiveOutcomeRecord,
  type EcologicalDilemmaBreakdown,
  type PricingModel,
  type SpikeMetricsReport,
} from "./metrics.ts";
export { AiSdkProvider } from "./providers/ai-sdk.ts";
export { createModel, type ModelChoice, type ModelRoute } from "./providers/models.ts";
export { ScriptedHeuristicProvider } from "./providers/scripted-heuristic.ts";
export type { LLMCompletionRequest, LLMCompletionResponse, LLMProviderPort, LLMTokenUsage } from "./providers/types.ts";
export { formatMarkdownReport, type ReportMetadata } from "./report.ts";
export { runSpike, type SpikeRunConfig, type SpikeRunOutput } from "./runner.ts";
export { Session } from "./session.ts";
export type * from "./types.ts";
