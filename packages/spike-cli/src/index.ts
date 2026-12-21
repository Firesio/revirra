export { parseCliArgs, runCli, type CliOptions } from "./cli.ts";
export {
  runEvalToolsProbe,
  type EvalToolStatus,
  type EvalToolsConfig,
  type EvalToolsReport,
} from "./eval-tools.ts";
export {
  loadWorldDataCatalogue,
  type LoadedCatalogueBundle,
  type LoadedSpikePack,
} from "./catalogue-loader.ts";
export { RealKernelAdapter, type RealKernelAdapterOptions } from "./kernel-adapter.ts";
export { LocalSpikeKernel } from "./local-kernel.ts";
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
export {
  assemblePromptBundle,
  buildDynamicTail,
  buildSemiStaticOrders,
  buildStaticPrefix,
  escapeUntrustedRf,
  estimateTokens,
  toChatMessages,
  wrapUntrustedRf,
  type ChatMessage,
} from "./prompt-builder.ts";
export {
  OpenAICompatProvider,
  type FetchLike,
  type OpenAICompatConfig,
} from "./providers/openai-compat.ts";
export { ScriptedHeuristicProvider } from "./providers/scripted-heuristic.ts";
export {
  extractPassiveThought,
  parseToolArguments,
  type ParsedToolArgs,
  type PassiveThoughtInput,
} from "./providers/thought-parser.ts";
export type {
  LLMCompletionRequest,
  LLMCompletionResponse,
  LLMProviderPort,
  LLMTokenUsage,
} from "./providers/types.ts";
export { formatMarkdownReport, type ReportMetadata } from "./report.ts";
export { runSpike, type SpikeRunConfig, type SpikeRunOutput } from "./runner.ts";
export { coordToH3, createSpikeWorld, hexDistance } from "./spike-world.ts";
export {
  STRUCTURE_ENGINEERING_SPECS,
  findStructureSpec,
  getToolSchemas,
  type StructureBomSpec,
} from "./tool-schemas.ts";
export type * from "./types.ts";
