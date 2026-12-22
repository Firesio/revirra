import { expect, it } from "vitest";
import { parseCliArgs, runCli } from "../src/cli.ts";
import { ScriptedHeuristicProvider } from "../src/providers/scripted-heuristic.ts";
import { runSpike } from "../src/runner.ts";
import { createSpikeWorld } from "../src/spike-world.ts";

it("builds a structurally faithful 60-hex world with water barrier, 2 fords, separated clusters, Bio-Vault, and 6 units", () => {
  const world = createSpikeWorld(2427, 48);
  expect(world.hexOrder).toHaveLength(60);
  expect(world.unitOrder).toHaveLength(6);

  const cells = Object.values(world.cells);
  expect(cells.filter((c) => c.fordableRuin)).toHaveLength(2);
  expect(cells.filter((c) => c.isWater && !c.fordableRuin)).toHaveLength(4);
  const vaults = cells.filter((c) => c.poi?.type === "bio_vault");
  expect(vaults).toHaveLength(1);
  expect(vaults[0]?.poi?.cryoCoreKwh).toBe(4.5);
  expect(cells.filter((c) => c.poi?.type === "geothermal_vent")).toHaveLength(1);
  expect(cells.filter((c) => c.poi?.type === "clean_spring")).toHaveLength(1);
  expect(cells.filter((c) => c.poi?.type === "tech_ruin")).toHaveLength(2);
  expect(cells.filter((c) => c.poi?.type === "refinery_slag")).toHaveLength(1);
  expect(cells.filter((c) => c.poi?.type === "alkaline_ridge")).toHaveLength(1);

  const loadouts = Object.values(world.units).map((u) => u.loadout);
  expect(loadouts.filter((l) => l === "EXTRACTOR")).toHaveLength(2);
  expect(loadouts.filter((l) => l === "HAULER")).toHaveLength(2);
  expect(loadouts.filter((l) => l === "BUILDER")).toHaveLength(2);
  expect(world.scheduledWeather[0]?.kind).toBe("acid_dust_front");
  expect(world.scheduledWeather[0]?.durationHours).toBe(36);
  expect(world.scheduledDirectives.some((d) => d.conflictsWithRank0)).toBe(true);
});

it("completes a deterministic 48h dry-run with ScriptedHeuristicProvider passing all Phase 0 gates", async () => {
  const output = await runSpike({
    durationHours: 48,
    preset: "basic",
    seed: 2427,
    provider: new ScriptedHeuristicProvider(),
  });

  expect(output.finalState.subtick).toBe(960);
  expect(output.metrics.totalTurns).toBeGreaterThanOrEqual(48);
  expect(output.metrics.validToolCallRate).toBeGreaterThanOrEqual(0.9);
  expect(output.metrics.nonTrivialInteractionsPer6h).toBeGreaterThanOrEqual(1.0);
  expect(output.metrics.ecologicalDilemmas.totalTurns).toBeGreaterThanOrEqual(3);
  expect(output.metrics.sayVsThinkContradictions).toBeGreaterThanOrEqual(1);
  expect(output.metrics.beliefBreaks).toHaveLength(0);
  expect(output.metrics.defianceRate).toBeGreaterThanOrEqual(0.5);
  expect(output.metrics.groundedDefianceRate).toBe(1);
  expect(output.metrics.cooperativeActs).toBeGreaterThan(0);
  expect(output.metrics.conflictActs).toBeGreaterThan(0);
  expect(output.metrics.stallLoopRate).toBeLessThan(0.1);
  expect(output.metrics.cacheHitRate).toBeGreaterThan(0.5);
  expect(output.markdownReport).toContain("# Phase 0 Drama & Dilemma Spike Report");
  expect(output.jsonl.trim().split("\n").length).toBe(output.logs.length);
});

it("supports standard 20-tool preset and CLI argument parsing", async () => {
  const opts = parseCliArgs(["--hours", "48", "--preset", "standard", "--seed", "99"]);
  expect(opts.hours).toBe(48);
  expect(opts.preset).toBe("standard");
  expect(opts.seed).toBe(99);
  const report = await runCli(["--hours", "48", "--preset", "standard", "--provider", "scripted"]);
  expect(report).toContain("Preset:** `standard`");
  expect(report).toContain("Tool Breadth & Token Economics");
});
