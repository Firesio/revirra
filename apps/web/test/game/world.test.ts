import { afterEach, describe, expect, test, vi } from "vitest";
import { backoffMs, fetchWorld, type SocketLike, WorldStream } from "../../app/game/world-client.js";
import { applyDiff, groundAt, mergeGround, regionsToLoad } from "../../app/game/world-state.js";
import type { WorldDiff } from "../../app/game/types.js";
import { cell, highlight, unit, world } from "./samples.js";

const diff = (more: Partial<WorldDiff> = {}): WorldDiff => ({ type: "WORLD_DIFF", epochMin: 603, subtick: 201, ...more });

afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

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
  test("every attempt says how much the page already knows, and stops when told to", () => {
    vi.useFakeTimers();
    const urls: string[] = []; const sockets: SocketLike[] = []; const seen: number[] = [];
    let since = 7;
    const stream = new WorldStream({
      url: () => `/ws?since=${String(since)}`, onDiff: (d) => { since = d.subtick; seen.push(d.subtick); }, onStatus: () => undefined, random: () => 0.5,
      openSocket: (url) => { urls.push(url); const s: SocketLike = { onopen: null, onmessage: null, onclose: null, close: () => undefined }; sockets.push(s); return s; },
    });
    stream.start();
    sockets[0]?.onmessage?.({ data: JSON.stringify(diff({ subtick: 9 })) });
    sockets[0]?.onmessage?.({ data: "{broken" });
    sockets[0]?.onclose?.();
    vi.advanceTimersByTime(1100);
    expect(urls).toEqual(["/ws?since=7", "/ws?since=9"]);
    expect(seen).toEqual([9]);
    stream.stop();
    sockets[1]?.onclose?.();
    vi.advanceTimersByTime(120_000);
    expect(urls).toHaveLength(2);
    expect(backoffMs(20, 1)).toBeLessThanOrEqual(84_000);
  });

  test("an unreachable or foreign answer is not a world", async () => {
    vi.stubGlobal("fetch", () => Promise.resolve(new Response("{}")));
    expect(await fetchWorld()).toBeNull();
    vi.stubGlobal("fetch", () => Promise.reject(new Error("offline")));
    expect(await fetchWorld()).toBeNull();
  });
});
