/** Spectators read plain sentences; routine console work and raw ids never reach them. */

import { expect, test } from "vitest";
import type { SectorKernel } from "../src/sector/kernel-adapter.ts";
import { epochLabel, highlightSentence } from "../src/sector/viewer-text.ts";
import { isRecord } from "../src/util.ts";
import { START_MS, makeKernel } from "./world-fixtures.ts";

const run = (kernel: SectorKernel, tool: string, args: Record<string, unknown>, note?: string) => kernel.executeTool("unit-01", tool, args, note, START_MS);

function story(kernel: SectorKernel): Record<string, unknown>[] {
  const units = kernel.buildWebSnapshots().bootstrap["units"];
  const unit = Array.isArray(units) ? units.find((u) => isRecord(u) && u["unitId"] === "unit-01") : undefined;
  const timeline = isRecord(unit) ? unit["timeline"] : undefined;
  return Array.isArray(timeline) ? timeline.filter(isRecord) : [];
}

test("speech without a thought still reaches the story", () => {
  const kernel = makeKernel();
  run(kernel, "transmit", { message: "Water at the ford.", scope: "local" });
  expect(story(kernel)).toMatchObject([{ radio: "Water at the ford.", thought: "" }]);
});

test("routine console work is left out, real work carries the thought behind it", () => {
  const kernel = makeKernel();
  run(kernel, "nvram_log", { mode: "append", content: "note to self" }, "Writing this down.");
  expect(story(kernel)).toEqual([]);
  kernel.stepSubtick(START_MS + 15_000);
  expect(run(kernel, "survey", {}, "I need to see what is around.").result).toContain("SURVEY");
  expect(story(kernel)).toMatchObject([{ action: "Surveying the area", thought: "I need to see what is around." }]);
  kernel.stepSubtick(START_MS + 30_000);
  run(kernel, "survey", {}, "Once more.");
  expect(story(kernel)).toHaveLength(1);
});

test("kernel summaries become sentences without ids", () => {
  expect(highlightSentence("KHOI-01 commissioned solar_pad (str_00030)")).toBe("KHOI-01 finished building solar_pad");
  expect(highlightSentence("Biosphere threshold reached at h3:8821626457fffff — living canopy established")).toBe("A patch of land came back to life");
  expect(highlightSentence("Weather front overhead — acid monsoon: fordable crossings flood, tailings wash downhill")).toBe("The weather turned: acid monsoon");
  expect(highlightSentence("KHOI-01 (SN-7) hull collapsed at h3:8821626457fffff — WRECK wreck_2 left on surface")).toBe("KHOI-01 was lost when its hull gave out");
  expect(highlightSentence("Escrow offer_1 on str_2 settled: BO-2 (NODE:dev-x) took 5 copper for 3 silicon_waste")).toBe("BO-2 took 5 copper for 3 silicon_waste in a trade");
  expect(epochLabel(0)).toBe("Day 1 · 08:00");
});
