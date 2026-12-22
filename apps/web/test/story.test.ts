import { describe, expect, test } from "vitest";
import { cameraFor, momentOf, pickStory, storyByKey } from "../src/director.js";
import { pickUnitBubbles, wrapToWidth } from "../src/overlay/bubbles.js";
import { podSpot } from "../src/scene.js";
import { resolveUnitStatus } from "../src/unit-status-badge.js";
import { highlight, unit, world } from "./samples.js";

const speaking = { latestRadio: "I need shelter.", latestRadioAtMin: 598, latestThought: "They will not come." };
const flight = { from: { lat: 35, lon: 139 }, to: { lat: -33, lon: -70 }, launchedAtEpochMin: 590, landsAtEpochMin: 640 };

describe("what the tour shows", () => {
  test("a robot losing its grip comes before talk, talk before routine and old news", () => {
    const lost = unit("lost", { belief: { score: 20, status: "AWAKENED", shadowMuted: true, flags: [] } });
    const now = world({ units: [unit("idle"), unit("talks", speaking), lost], highlights: [highlight("old", { epochMin: -1000 })] });
    const seen: string[] = [];
    for (let i = 0; i < 4; i += 1) seen.push(pickStory(now, seen, [])?.key ?? "");
    expect(seen).toEqual(["lost", "talks", "old", "idle"]);
    expect(pickStory(now, seen, [])?.key).toBe("lost");
  });

  test("a story keeps up with the world and carries what was said and thought", () => {
    const now = world({ units: [unit("talks", speaking)] });
    expect(storyByKey(now, "talks")).toMatchObject({ live: true, says: "I need shelter.", thinks: "They will not come.", headline: "TALKS is on the radio" });
    expect(storyByKey(world({ units: [unit("talks", { ...speaking, latestRadioAtMin: 1 })] }), "talks")?.says).toBeUndefined();
    expect(storyByKey(world(), "talks")).toBeNull();
  });

  test("past events say when they were, and those without a place are left out", () => {
    const now = world({ highlights: [highlight("a", { epochMin: 100, epochLabel: "Day 1 · 09:40" }), highlight("b", { lat: undefined })] });
    expect(pickStory(now, [], [])).toMatchObject({ key: "a", live: false, label: "Earlier · Day 1 · 09:40" });
    expect(pickStory(now, ["a"], [])?.key).toBe("a");
    expect(pickStory(world(), [], [])).toBeNull();
  });

  test("a storm is shown whole", () => {
    const now = world({ highlights: [highlight("front", { radiusKm: 300 })] });
    expect(pickStory(now, [], [])?.distKm).toBeGreaterThan(600);
  });

  test("a flight is watched from far enough to see both ends", () => {
    const pod = unit("pod", { transit: flight });
    expect(momentOf(pod, 600).text).toBe("is in flight");
    expect(momentOf(pod, 635).text).toBe("is about to land");
    expect(cameraFor(pod).distKm).toBeGreaterThan(15_000);
    expect(podSpot(flight.from, flight.to, 0)).toMatchObject({ altitudeKm: 0 });
    expect(podSpot(flight.from, flight.to, 0.5).altitudeKm).toBeGreaterThan(500);
  });
});

describe("robots on the map", () => {
  test("only fresh words are shown, and thoughts only for the robot being watched", () => {
    const units = [unit("a", speaking), unit("b", { ...speaking, latestRadioAtMin: 100 }), unit("c", { latestThought: "Quiet." })];
    expect(pickUnitBubbles(units, null, 600, 3).map((b) => b.unitId)).toEqual(["a"]);
    expect(pickUnitBubbles(units, "c", 600, 3).map((b) => b.unitId)).toContain("c");
    expect(wrapToWidth("one two three four five", 9, 2, (t) => t.length)).toHaveLength(2);
  });

  test("a healthy idle robot is quiet, a flight and a belief alarm are not", () => {
    expect(resolveUnitStatus(unit("a")).quiet).toBe(true);
    expect(resolveUnitStatus(unit("a", { transit: flight })).label).toBe("In flight");
    expect(resolveUnitStatus(unit("a", { belief: { score: 10, status: "AWAKENED", shadowMuted: true, flags: [] } })).alert).toBe(true);
  });
});
