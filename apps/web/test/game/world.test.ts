import { afterEach, describe, expect, test, vi } from "vitest";
import { fetchWorld, reconnectDelays, WorldStream } from "../../app/game/world-client.js";
import { applyDiff, groundAt, holdersOf, mergeGround, regionsToLoad } from "../../app/game/world-state.js";
import type { WorldDiff } from "../../app/game/types.js";
import { cell, highlight, unit, world } from "./samples.js";

const diff = (more: Partial<WorldDiff> = {}): WorldDiff => ({ type: "WORLD_DIFF", epochMin: 603, subtick: 201, ...more });

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

/** Stands in for the browser's socket under the reconnecting one. */
class FakeSocket extends EventTarget {
  static readonly opened: FakeSocket[] = [];
  readyState = 0;
  binaryType = "blob";
  constructor(readonly url: string) { super(); FakeSocket.opened.push(this); }
  send(): void {}
  close(): void { this.readyState = 3; }
  say(type: "open" | "close"): void { this.readyState = type === "open" ? 1 : 3; this.dispatchEvent(new Event(type)); }
  deliver(data: string): void { this.dispatchEvent(new MessageEvent("message", { data })); }
}

describe("live changes", () => {
  test("a list that is missing did not change; a `null` supply drop did", () => {
    const before = world({ units: [unit("a"), unit("b")], supplyDrop: { lat: 1, lon: 2, landsAtEpochMin: 700, place: "x" }, highlights: [highlight("h1")] });
    const quiet = applyDiff(before, diff());
    expect(quiet.units).toBe(before.units);
    expect(quiet.supplyDrop).toBe(before.supplyDrop);
    expect(quiet).toMatchObject({ epochMin: 603, subtick: 201 });
    const busy = applyDiff(before, diff({ units: [unit("b", { hullPct: 40 })], unitIds: ["b"], supplyDrop: null, highlights: [highlight("h2"), highlight("h1")] }));
    expect(busy.units.map((u) => [u.unitId, u.hullPct])).toEqual([["b", 40]]);
    expect(busy.supplyDrop).toBeNull();
    expect(busy.highlights.map((h) => h.id)).toEqual(["h2", "h1"]);
    expect(applyDiff(before, diff({ subtick: 5 }))).toBe(before);
  });

  test("ground that lost its filter field changes hands without the ground itself being sent again", () => {
    const [near, far] = [cell("near", 0, 0), cell("far", 0, 1)];
    const held = [{ nodeId: "n1", color: "#fff", full: [near.h3Index, far.h3Index], weak: [] }];
    const before = applyDiff(world(), diff({ territories: held }));
    expect(holdersOf(before.territories).get("far")).toEqual({ nodeId: "n1", color: "#fff", isFull: true });
    const cut = applyDiff(before, diff({ epochMin: 606, subtick: 202, territories: [{ nodeId: "n1", color: "#fff", full: ["near"], weak: [] }] }));
    expect(holdersOf(cut.territories).get("far")).toBeUndefined();
    expect(applyDiff(before, diff({ epochMin: 606, subtick: 202 })).territories).toBe(before.territories);
  });

  test("ground is found under a tap and kept when nothing came", () => {
    const ground = mergeGround(new Map(), [cell("x", 10, 10), cell("y", 10.02, 10)]);
    expect(groundAt(ground, { lat: 10.003, lon: 10.002 })?.h3Index).toBe("x");
    expect(groundAt(ground, { lat: 11, lon: 10 })).toBeUndefined();
    expect(mergeGround(ground, [])).toBe(ground);
  });

  test("a region is asked for once, and only near the view", () => {
    const region = (id: string, lat: number, chartedCells = 5) => ({ id, lat, lon: 0, place: "", chartedCells, units: 0, structures: 0, living: 0 });
    const regions = [region("near", 0.5), region("far", 40), region("bare", 0, 0)];
    expect(regionsToLoad(regions, { lat: 0, lon: 0 }, 30, new Set())).toEqual(["near"]);
    expect(regionsToLoad(regions, { lat: 0, lon: 0 }, 30, new Set(["near"]))).toEqual([]);
  });
});

describe("connection", () => {
  test("every attempt says how much the page already knows, and stops when told to", async () => {
    vi.useFakeTimers();
    FakeSocket.opened.length = 0;
    const seen: number[] = []; const statuses: string[] = [];
    let since = 7;
    const stream = new WorldStream({
      url: () => `/ws?since=${String(since)}`, onDiff: (d) => { since = d.subtick; seen.push(d.subtick); }, onStatus: (s) => statuses.push(s), random: () => 0.5,
      WebSocket: FakeSocket,
    });
    stream.start();
    await vi.advanceTimersByTimeAsync(1);
    const [first] = FakeSocket.opened;
    first?.say("open");
    first?.deliver(JSON.stringify(diff({ subtick: 9 })));
    first?.deliver("{broken");
    first?.deliver(JSON.stringify({ type: "WORLD_DIFF" }));
    first?.say("close");
    await vi.advanceTimersByTimeAsync(1100);
    expect(FakeSocket.opened.map((s) => s.url)).toEqual(["/ws?since=7", "/ws?since=9"]);
    expect(seen).toEqual([9]);
    expect(statuses).toContain("live");
    expect(statuses).toContain("offline");
    stream.stop();
    FakeSocket.opened[1]?.say("close");
    await vi.advanceTimersByTimeAsync(120_000);
    expect(FakeSocket.opened).toHaveLength(2);
    expect(reconnectDelays(1).maxReconnectionDelay).toBeLessThanOrEqual(84_000);
    expect(reconnectDelays(0).minReconnectionDelay).toBeGreaterThanOrEqual(600);
  });

  test("an unreachable or foreign answer is not a world", async () => {
    vi.stubGlobal("fetch", () => Promise.resolve(new Response("{}")));
    expect(await fetchWorld()).toBeNull();
    vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")));
    expect(await fetchWorld()).toBeNull();
  });

});

describe("an open page", () => {
  test("a newer server's extra fields and names do not break an open page", async () => {
    const newer = { ...world({ units: [unit("a")] }), moons: 2, units: [{ ...unit("a"), mood: "calm", weather: "ash_fall" }] };
    vi.stubGlobal("fetch", () => Promise.resolve(Response.json(newer)));
    expect((await fetchWorld())?.units).toMatchObject([{ unitId: "a", weather: "ash_fall" }]);
    vi.stubGlobal("fetch", () => Promise.resolve(Response.json({ ...newer, units: [{ unitId: "a" }] })));
    expect(await fetchWorld()).toBeNull();
  });
});
