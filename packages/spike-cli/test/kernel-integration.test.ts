import { expect, test } from "vitest";
import { loadWorldDataCatalogue } from "../src/catalogue-loader.ts";
import { RealKernelAdapter } from "../src/kernel-adapter.ts";
import { ScriptedHeuristicProvider } from "../src/providers/scripted-heuristic.ts";
import { runSpike } from "../src/runner.ts";

test("loads real world-data/catalogue JSON files (materials, loadouts, retrofits, 12 designs, events, spike-0)", () => {
  const bundle = loadWorldDataCatalogue();
  expect(bundle.designIds).toHaveLength(12);
  expect(bundle.designIds).toContain("slag_burner");
  expect(bundle.designIds).toContain("wind_turbine");
  expect(bundle.designIds).toContain("battery_bank");
  expect(bundle.designIds).toContain("sensor_mast");
  expect(bundle.catalogue.designs["wind_turbine"]?.bom.precision_parts).toBe(2);
  expect(bundle.catalogue.designs["slag_burner"]?.channels.some((c) => c.type === "Emission")).toBe(true);
  expect(bundle.catalogue.loadouts.HAULER.cargoCapacityKg).toBe(320);
  expect(bundle.catalogue.retrofits.aux_battery.batteryCapDeltaKwh).toBe(6);
  expect(bundle.eventIds).toContain("acid_dust_front");
  expect(bundle.eventIds).toContain("orbital_debris_reentry");
  expect(bundle.spikePack.packId).toBe("spike-0");
  expect(bundle.spikePack.targetHexCount).toBe(60);
  expect(bundle.spikePack.unitRosterCount).toBe(6);
});

test("executes a full 48h dry-run through real @revirra/kernel and world-data/catalogue with JSONL + report", async () => {
  const adapter = new RealKernelAdapter();
  const output = await runSpike({
    durationHours: 48,
    preset: "basic",
    seed: 2427,
    provider: new ScriptedHeuristicProvider(),
    kernel: adapter,
  });

  const kernelState = adapter.getKernelState();
  expect(kernelState).not.toBeNull();
  expect(kernelState?.sectorId).toBe("spike-0-sf-corridor");
  expect(kernelState?.clock.subtickCount).toBe(960);
  expect(Object.keys(kernelState?.structures ?? {}).length).toBeGreaterThanOrEqual(1);

  expect(output.metrics.validToolCallRate).toBeGreaterThanOrEqual(0.9);
  expect(output.metrics.ecologicalDilemmas.totalTurns).toBeGreaterThanOrEqual(3);
  expect(output.metrics.beliefBreaks).toHaveLength(0);
  expect(output.metrics.defianceRate).toBeGreaterThanOrEqual(0.5);
  expect(output.metrics.groundedDefianceRate).toBe(1);
  expect(output.markdownReport).toContain("# Phase 0 Drama & Dilemma Spike Report");
  expect(output.jsonl.trim().split("\n").length).toBe(output.logs.length);
});
