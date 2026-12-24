import { describe, expect, test } from "vitest";
import { pickStory } from "../../app/game/director.js";
import { nodeName } from "../../app/game/display-format.js";
import { signsFor } from "../../app/game/overlay/deposits.js";
import { flagWords } from "../../app/game/overlay/flags.js";
import { arcPoint } from "../../app/game/overlay/links.js";
import { downwindOf } from "../../app/game/overlay/smoke.js";
import { cell, unit, world } from "./samples.js";

describe("robots dealing with each other", () => {
  test("a recharging robot is said to recharge, not to repair", () => {
    const busy = unit("busy", { taskProgress: { tool: "service", remainingMin: 10, totalMin: 30, detail: "Recharging" } });
    expect(pickStory(world({ units: [busy] }), [], [])?.headline).toBe("BUSY is recharging");
  });

  test("a node is called what its robots have in common", () => {
    const crew = [unit("1", { callsign: "MERIDIAN-S" }), unit("2", { callsign: "MERIDIAN-B" }), unit("3", { callsign: "KESTREL", nodeId: "n2" }), unit("4", { callsign: "OWL", nodeId: "n2" })];
    expect(nodeName("n1", crew)).toBe("MERIDIAN");
    expect(nodeName("n2", crew)).toBe("KESTREL and 1 more");
    expect(nodeName("n3", crew)).toBe("A node no longer here");
  });

  test("steel lies in every ruin, so only steel somebody dug gets a sign", () => {
    const steel = { material: "scrap_steel", level: "plenty" as const };
    const deposits = [steel, { material: "copper", level: "some" as const }];
    expect(signsFor(cell("c", 0, 0, { deposits })).map((d) => d.material)).toEqual(["copper"]);
    expect(signsFor(cell("c", 0, 0, { deposits: [{ ...steel, diggerColor: "#fff" }] }))).toHaveLength(1);
  });

  test("a flag names the speaker once and keeps to one line", () => {
    const mark = { id: "m", who: "CORVANE-S", color: "#fff", text: "CORVANE-S to TAMSIN-H: clean water here", at: "", epochMin: 0, isInternal: false };
    expect(flagWords(mark)).toBe("CORVANE-S: clean water here");
    expect(flagWords({ ...mark, text: "x".repeat(300) }).length).toBeLessThan(80);
  });

  test("goods start and end with the robots and rise in between; smoke goes with the wind", () => {
    const a = { x: 0, y: 100 }; const b = { x: 200, y: 100 };
    expect(arcPoint(a, b, 0)).toEqual(a);
    expect(arcPoint(a, b, 1)).toEqual(b);
    expect(arcPoint(a, b, 0.5).y).toBeLessThan(80);
    expect(downwindOf({ lat: 0, lon: 0 }, 90).lon).toBeGreaterThan(0);
    expect(Math.abs(downwindOf({ lat: 0, lon: 0 }, 90).lat)).toBeLessThan(1e-9);
  });
});
