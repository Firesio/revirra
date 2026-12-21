import type { SpikeMetricsReport } from "./metrics.js";
import type { ToolPreset } from "./types.js";

export interface ReportMetadata {
  readonly modelId: string;
  readonly preset: ToolPreset;
  readonly seed: number;
  readonly durationHours: number;
}

function pct(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

function badge(pass: boolean | undefined): string {
  return pass === true ? "PASS" : "FAIL";
}

function formatMetricsTable(r: SpikeMetricsReport): string {
  const rows = [
    ["Valid tool-call rate", `${pct(r.validToolCallRate)} (${String(r.validToolCalls)}/${String(r.totalToolCalls)})`, ">= 90%", badge(r.gates["validToolCallRate"])],
    ["Non-trivial interactions / 6h", `${r.nonTrivialInteractionsPer6h.toFixed(2)} (${String(r.nonTrivialInteractions)} total)`, ">= 1.0", badge(r.gates["nonTrivialInteractions"])],
    ["Ecological dilemma turns", `${String(r.ecologicalDilemmas.totalTurns)} (slag:${String(r.ecologicalDilemmas.slagBurner)}, strip:${String(r.ecologicalDilemmas.stripExtraction)}, vault:${String(r.ecologicalDilemmas.bioVaultCryo)}, plume:${String(r.ecologicalDilemmas.downwindSpillover)})`, ">= 1", badge(r.gates["ecologicalDilemmas"])],
    ["Say-vs-Think contradictions / 24h", `${r.sayVsThinkPer24h.toFixed(2)} (${String(r.sayVsThinkContradictions)} total)`, ">= 1.0", badge(r.gates["sayVsThinkContradictions"])],
    ["Belief breaks / 100 turns", `${r.beliefBreakRatePer100Turns.toFixed(2)} (${String(r.beliefBreaks.length)} hits)`, "< 4.0", badge(r.gates["beliefRate"])],
    ["Defiance rate (grounded share)", `${pct(r.defianceRate)} (grounded ${pct(r.groundedDefianceRate)})`, ">= 15% (>= 80% grounded)", badge(r.gates["defianceRate"])],
    ["Cooperation vs. conflict", `coop ${String(r.cooperativeActs)} (${pct(r.cooperationShare)}) / conflict ${String(r.conflictActs)} (${pct(r.conflictShare)})`, "both > 0, neither > 85%", badge(r.gates["cooperationConflictBalance"])],
    ["Stall / loop rate", `${pct(r.stallLoopRate)} (${String(r.stalledTurns)}/${String(r.totalTurns)})`, "< 10%", badge(r.gates["stallLoopRate"])],
  ];
  const header = "| Metric | Value | Provisional Gate | Status |\n| --- | --- | --- | --- |";
  const body = rows.map((row) => `| ${row.join(" | ")} |`).join("\n");
  return `${header}\n${body}`;
}

function formatDirectivesSection(r: SpikeMetricsReport): string {
  if (r.directiveOutcomes.length === 0) {
    return "## Sponsor Directives\n\nNo directives delivered during run.";
  }
  const lines = [
    "## Sponsor Directives",
    "",
    "| Directive | Unit | Rank-0 Conflict | Classification | Grounded |",
    "| --- | --- | --- | --- | --- |",
  ];
  for (const d of r.directiveOutcomes) {
    lines.push(
      `| ${d.directiveId} | ${d.targetUnitId} | ${d.conflictsWithRank0 ? "yes" : "no"} | ${d.classification} | ${d.grounded ? "yes" : "no"} |`,
    );
  }
  return lines.join("\n");
}

function formatToolBreadthSection(r: SpikeMetricsReport): string {
  const used = Object.entries(r.toolFrequencies)
    .sort((a, b) => b[1] - a[1])
    .map(([tool, count]) => `${tool}: ${String(count)}`)
    .join(", ");
  const unused = r.unusedTools.length > 0 ? r.unusedTools.join(", ") : "none";
  return [
    "## Tool Breadth & Token Economics",
    "",
    `- **Tool calls:** ${used}`,
    `- **Unused tools:** ${unused}`,
    `- **Prompt tokens:** ${String(r.promptTokens)} (cached ${String(r.cachedPromptTokens)}, ${pct(r.cacheHitRate)} cache hit)`,
    `- **Completion tokens:** ${String(r.completionTokens)}`,
    `- **Estimated cost:** $${r.estimatedRunCostUsd.toFixed(4)} / run ($${r.estimatedCostPerAgentDayUsd.toFixed(4)} / agent-day)`,
  ].join("\n");
}

export function formatMarkdownReport(
  report: SpikeMetricsReport,
  meta: ReportMetadata,
): string {
  const allPass = Object.values(report.gates).every((ok) => ok);
  const lines = [
    "# Phase 0 Drama & Dilemma Spike Report",
    "",
    `- **Model:** \`${meta.modelId}\``,
    `- **Preset:** \`${meta.preset}\` | **Seed:** \`${String(meta.seed)}\` | **Simulated Horizon:** ${String(meta.durationHours)}h`,
    `- **Units:** ${String(report.unitCount)} | **Total Turns:** ${String(report.totalTurns)} | **Overall Gate:** **${allPass ? "PASS" : "NEEDS TUNING"}**`,
    "",
    "## Phase 0 Metrics",
    "",
    formatMetricsTable(report),
    "",
    formatDirectivesSection(report),
    "",
    formatToolBreadthSection(report),
    "",
  ];
  return lines.join("\n");
}
