export { parseCliArgs, runCli, type CliOptions } from "./cli.js";
export { LocalSpikeKernel } from "./local-kernel.js";
export {
  DEFAULT_FLASH_PRICING,
  evaluateSpikeMetrics,
  parseSpikeJsonl,
  type BeliefBreakFinding,
  type DirectiveOutcomeRecord,
  type EcologicalDilemmaBreakdown,
  type PricingModel,
  type SpikeMetricsReport,
} from "./metrics.js";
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
} from "./prompt-builder.js";
export {
  OpenAICompatProvider,
  type FetchLike,
  type OpenAICompatConfig,
} from "./providers/openai-compat.js";
export { ScriptedHeuristicProvider } from "./providers/scripted-heuristic.js";
export {
  extractPassiveThought,
  parseToolArguments,
  type ParsedToolArgs,
  type PassiveThoughtInput,
} from "./providers/thought-parser.js";
export type {
  LLMCompletionRequest,
  LLMCompletionResponse,
  LLMProviderPort,
  LLMTokenUsage,
} from "./providers/types.js";
export { formatMarkdownReport, type ReportMetadata } from "./report.js";
export { runSpike, type SpikeRunConfig, type SpikeRunOutput } from "./runner.js";
export { coordToH3, createSpikeWorld, hexDistance } from "./spike-world.js";
export {
  STRUCTURE_ENGINEERING_SPECS,
  findStructureSpec,
  getToolSchemas,
  type StructureBomSpec,
} from "./tool-schemas.js";
export type * from "./types.js";
