/** Spectators read plain sentences; routine console work and raw ids never reach them. */

import { expect, test } from "vitest";
import type { WorldKernel } from "../../server/world/world-kernel.ts";
import { epochLabel, highlightSentence } from "../../server/world/viewer-text.ts";
import { buildHighlights } from "../../server/world/web-highlights.ts";
import { detailUnit } from "../../server/world/web-units.ts";
import { isRecord } from "../../server/util.ts";
import { START_MS, makeKernel } from "./world-fixtures.ts";

const run = (kernel: WorldKernel, tool: string, args: Record<string, unknown>, note?: string) => kernel.executeTool("unit-01", tool, args, note, START_MS);

function story(kernel: WorldKernel): Record<string, unknown>[] {
  const unit = kernel.state.agents["unit-01"];
  const timeline = unit ? detailUnit(unit, kernel.viewer())["timeline"] : [];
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
  expect(highlightSentence("LARK-01 commissioned solar_pad (str_00030)")).toBe("LARK-01 finished building solar_pad");
  expect(highlightSentence("Biosphere threshold reached at h3:8821626457fffff — living canopy established")).toBe("A patch of land came back to life");
  expect(highlightSentence("Weather front overhead — acid monsoon: fordable crossings flood, tailings wash downhill")).toBe("The weather turned: acid monsoon");
  expect(highlightSentence("LARK-01 (SN-7) hull collapsed at h3:8821626457fffff — WRECK wreck_2 left on surface")).toBe("LARK-01 was lost when its hull gave out");
  expect(highlightSentence("Escrow offer_1 on str_2 settled: BO-2 (NODE:dev-x) took 5 copper for 3 silicon_waste")).toBe("BO-2 took 5 copper for 3 silicon_waste in a trade");
  expect(epochLabel(0)).toBe("Day 1 · 08:00");
});

test("a weather story says where the front is and how far it reaches", () => {
  const { state } = makeKernel();
  state.recentHighlights = [{ eventId: "e1", epochMin: 10, score: 70, category: "world_event", summary: "Weather front overhead — acid monsoon: x", area: { lat: -33.45678, lon: -70.6, radiusKm: 180.4 }, agentIds: [] }];
  expect(buildHighlights(state, { thoughts: [], transmissions: [], commandOutcomes: [] })[0]).toMatchObject({ title: "The weather turned: acid monsoon", lat: -33.457, lon: -70.6, radiusKm: 180 });
});
