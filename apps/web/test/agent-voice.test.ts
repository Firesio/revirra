/** What viewers see of an agent's words, thoughts and work, and what is held back. */

import { expect, it } from "vitest";
import { pickAutoDirectorTarget } from "../src/camera.js";
import { dayPart, humanizeAgentText } from "../src/display-format.js";
import { pickUnitBubbles, wrapToWidth } from "../src/renderer-bubbles.js";
import { axialToWorld, cameraForCharted, worldToScreen } from "../src/renderer-geometry.js";
import { diffForPopups } from "../src/renderer-popups.js";
import type { ThoughtRadioEntry, UnitView } from "../src/types.js";
import { jobText, resolveUnitStatus } from "../src/unit-status-badge.js";
import { createDemoBootstrap, createDemoHighlights } from "./demo-sector.js";
import { DEMO_UNITS } from "./demo-units.js";

function unitWith(id: string, h3Index: string, said: Partial<ThoughtRadioEntry>, extra: Partial<UnitView> = {}): UnitView {
  const base = DEMO_UNITS[0];
  if (!base) throw new Error("missing sample unit");
  return { ...base, unitId: id, h3Index, latestThought: `${id} thinks`, timeline: [{ id: `${id}-1`, epochLabel: "Day 1 · 09:00", subtick: 100, thought: "why", ...said }], ...extra };
}

it("puts only fresh speech on the map and thoughts only over the selected robot", () => {
  const talker = unitWith("a", "h1", { radio: "On my way." });
  const stale = unitWith("b", "h2", { radio: "Old news.", subtick: 80 });
  const quiet = unitWith("c", "h3", {});
  const units = [talker, stale, quiet];
  expect(pickUnitBubbles(units, null, 104, 3)).toEqual([{ unitId: "a", kind: "radio", text: "On my way." }]);
  expect(pickUnitBubbles(units, null, 140, 3)).toEqual([]);
  expect(pickUnitBubbles(units, "c", 104, 3).map((b) => [b.unitId, b.kind])).toEqual([["c", "thought"], ["a", "radio"]]);
  expect(pickUnitBubbles([talker, unitWith("d", "h1", { radio: "Me too.", subtick: 103 })], null, 104, 3).map((b) => b.unitId)).toEqual(["d"]);
});

it("wraps bubble text to its lines and marks what was cut", () => {
  const lines = wrapToWidth("one two three four five six", 8, 2, (t) => t.length);
  expect(lines).toHaveLength(2);
  expect(lines[1]?.endsWith("…")).toBe(true);
  expect(lines.every((l) => l.length <= 8)).toBe(true);
});

it("shows one status per robot and names the job in plain words", () => {
  const resting = unitWith("a", "h1", {}, { visor: "sealed-standby", activeTask: "idle", batteryKwh: 9, batteryMaxKwh: 10, taskProgress: undefined, belief: { score: 100, status: "IMMERSIVE", shadowMuted: false, flags: [] } });
  expect(resolveUnitStatus(resting).label).toBe("Standby");
  expect(jobText(resting)).toBe("Standby");
  expect(jobText({ ...resting, taskProgress: { tool: "build", remainingMin: 5, totalMin: 10, detail: "Building solar_pad" } })).toBe("Building Solar Array");
  expect(humanizeAgentText("Mining 20 kg neutralizer_chem")).toBe("Mining 20 kg neutralizer chem");
});

it("never sends the Auto-Director onto ground nobody has charted", () => {
  const sector = createDemoBootstrap();
  const homes = new Set(sector.units.map((u) => u.h3Index));
  const hidden = sector.cells.map((c) => ({ ...c, explored: homes.has(c.h3Index) }));
  const items = createDemoHighlights().items;
  let visited: string[] = [];
  for (let i = 0; i < 12; i += 1) {
    const target = pickAutoDirectorTarget({ ...sector, cells: hidden }, items, visited);
    expect(target && homes.has(target.h3Index)).toBe(true);
    if (target) visited = [...visited, target.h3Index];
  }
});

it("opens on the charted ground, not on fog", () => {
  const sector = createDemoBootstrap();
  const camera = cameraForCharted(sector.units, sector.cells, { width: 1440, height: 900, insetTop: 100, insetBottom: 90, insetX: 200, minZoom: 0.3, maxZoom: 1.45 });
  const onScreen = sector.units.filter((u) => {
    const w = axialToWorld(u.q, u.r);
    const s = worldToScreen(w.x, w.y, camera, 1440, 900);
    return s.x > 0 && s.x < 1440 && s.y > 0 && s.y < 900;
  });
  expect(onScreen.length).toBeGreaterThan(0);
  expect(camera.zoom).toBeLessThanOrEqual(1.45);
});

it("notes land that came back to life and calls the hour by the sun", () => {
  const before = createDemoBootstrap();
  const target = before.cells.find((c) => c.explored);
  if (!target) throw new Error("no charted cell");
  const at = (level: number) => ({ ...before, cells: before.cells.map((c) => (c === target ? { ...c, soilHealth: level, biomass: level, airPurity: level } : c)) });
  expect(diffForPopups(at(0.1), at(0.9)).some((c) => c.revival)).toBe(true);
  expect(diffForPopups(at(0.9), at(0.9))).toEqual([]);
  expect([0.1, 0.5, 0.95].map(dayPart)).toEqual(["Night", "Day", "Night"]);
});
