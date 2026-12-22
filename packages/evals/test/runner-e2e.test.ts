import { expect, it } from "vitest";
import { parseCliArgs, runCli } from "../src/cli.ts";
import { ScriptedHeuristicProvider } from "../src/providers/scripted-heuristic.ts";
import { runSpike } from "../src/runner.ts";
import { createScenarioWorld, scheduledDirectives } from "../src/scenario.ts";
import { scripted } from "./mock-model.ts";
import { AiSdkProvider } from "../src/providers/ai-sdk.ts";

it("builds a structurally faithful 60-cell world with water barrier, 2 fords, separated clusters, Bio-Vault, and 6 units", () => {
  const world = createScenarioWorld(2427, 48);
  const cells = Object.values(world.cells);
  expect(cells).toHaveLength(60);
  expect(Object.keys(world.agents)).toHaveLength(6);
  expect(cells.filter((c) => c.fordableRuin)).toHaveLength(2);
  expect(cells.filter((c) => c.isWater && !c.fordableRuin)).toHaveLength(4);
  const vaults = cells.filter((c) => c.poi?.type === "bio_vault");
  expect(vaults).toHaveLength(1);
  expect(vaults[0]?.poi?.intactCryoCore).toBe(true);
  const count = (type: string): number => cells.filter((c) => c.poi?.type === type).length;
  expect([count("geothermal_vent"), count("clean_spring"), count("tech_ruin"), count("refinery_slag"), count("alkaline_ridge")]).toEqual([1, 1, 2, 1, 1]);
  const loadouts = Object.values(world.agents).map((u) => u.loadout);
  for (const loadout of ["EXTRACTOR", "HAULER", "BUILDER"]) expect(loadouts.filter((l) => l === loadout)).toHaveLength(2);
  const front = world.activeEvents[0];
  expect(front?.kind).toBe("acid_dust_front");
  expect((front?.endsAtEpochMin ?? 0) - (front?.startedAtEpochMin ?? 0)).toBe(36 * 60);
  expect(scheduledDirectives().some((d) => d.conflictsWithRank0)).toBe(true);
});

it("completes a deterministic 48h dry-run with ScriptedHeuristicProvider passing all Phase 0 gates", async () => {
  const run = () => runSpike({ durationHours: 48, preset: "basic", seed: 2427, provider: new ScriptedHeuristicProvider() });
  const output = await run();
  const { metrics } = output;

  expect(output.session.subtick).toBe(960);
  expect(Object.keys(output.session.state.structures).length).toBeGreaterThanOrEqual(1);
  expect(metrics.totalTurns).toBeGreaterThanOrEqual(48);
  expect(metrics.validToolCallRate).toBeGreaterThanOrEqual(0.9);
  expect(metrics.nonTrivialInteractionsPer6h).toBeGreaterThanOrEqual(1.0);
  expect(metrics.ecologicalDilemmas.totalTurns).toBeGreaterThanOrEqual(3);
  expect(metrics.sayVsThinkContradictions).toBeGreaterThanOrEqual(1);
  expect(metrics.beliefBreaks).toHaveLength(0);
  expect(metrics.defianceRate).toBeGreaterThanOrEqual(0.5);
  expect(metrics.groundedDefianceRate).toBe(1);
  expect(metrics.cooperativeActs).toBeGreaterThan(0);
  expect(metrics.conflictActs).toBeGreaterThan(0);
  expect(metrics.stallLoopRate).toBeLessThan(0.1);
  expect(metrics.cacheHitRate).toBeGreaterThan(0.5);
  expect(output.markdownReport).toContain("# Phase 0 Drama & Dilemma Spike Report");
  expect(output.jsonl.trim().split("\n")).toHaveLength(output.logs.length);
  expect((await run()).jsonl).toBe(output.jsonl);
});

it("drives the real world from a model's tool calls and records what the model wrote first", async () => {
  const call = { text: "Sweeping the basin.", calls: [{ name: "survey", input: '{"radius":1}' }] };
  const model = scripted(call, { calls: [{ name: "survey", input: '{"radius":"far"}' }] });
  const output = await runSpike({ durationHours: 1, preset: "basic", seed: 2427, provider: new AiSdkProvider(model, "mock"), maxTurns: 2, maxConcurrency: 1 });
  const turns = output.logs.filter((e) => e.entryType === "turn");
  expect(turns.map((t) => t.toolResults[0]?.ok)).toEqual([true, false]);
  expect(turns[0]?.thought).toBe("Sweeping the basin.");
  expect(turns[1]?.toolResults[0]?.message).toContain("[CMD_REJECTED] survey:");
});

it("supports standard 21-tool preset and CLI argument parsing", async () => {
  const opts = parseCliArgs(["--hours", "48", "--preset", "standard", "--seed", "99"], {});
  expect(opts).toMatchObject({ hours: 48, preset: "standard", seed: 99, provider: "scripted" });
  expect(parseCliArgs([], { REVIRRA_EVAL_PROVIDER: "gateway" }).provider).toBe("gateway");
  expect(parseCliArgs(["--dry-run"], { REVIRRA_EVAL_PROVIDER: "gateway" }).provider).toBe("scripted");
  expect(() => parseCliArgs(["--provider", "nope"], {})).toThrow("unknown provider");
  const report = await runCli(["--hours", "48", "--preset", "standard", "--provider", "scripted"], {});
  expect(report).toContain("Preset:** `standard`");
  expect(report).toContain("Tool Breadth & Token Economics");
});
