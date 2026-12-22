import { expect, it } from "vitest";
import {
  SpectatorDiffStream,
  aliasPrivateRadio,
  applySubtickDiff,
  computeBackoffMs,
  fetchSectorSnapshots,
  type WebSocketLike,
} from "../src/data-client.js";
import { createDemoBootstrap } from "../src/demo-sector.js";
import type { SubtickDiff } from "../src/types.js";

it("aliases raw private radio frequencies into spectator-safe [PRIVATE CH-α/β] labels", () => {
  const masked = aliasPrivateRadio("Switch to freq-739 now, backup on freq-117 and freq-739.");
  expect(masked).toContain("[PRIVATE CH-α]");
  expect(masked).toContain("[PRIVATE CH-β]");
  expect(masked).not.toContain("freq-739");
  expect(masked).not.toContain("freq-117");
});

it("falls back cleanly to rich SF Bay demo snapshots when CDN endpoints are unavailable", async () => {
  const result = await fetchSectorSnapshots("https://example.invalid/cdn", "s01-sf-bay", async () =>
    Promise.resolve({ ok: false, json: () => Promise.resolve({}) }),
  );
  expect(result.usedDemoFallback).toBe(true);
  expect(result.bootstrap.sectorId).toBe("s01-sf-bay");
  expect(result.bootstrap.cells.length).toBeGreaterThanOrEqual(150);
  expect(result.bootstrap.units.length).toBe(4);
  expect(result.highlights.items.length).toBeGreaterThanOrEqual(4);
  expect(result.chronicle.modelStandings.length).toBeGreaterThanOrEqual(3);
});

it("applies monotonic SUBTICK_DIFF patches, ignores stale subticks, and aliases incoming RF", () => {
  const initial = createDemoBootstrap();
  const targetCell = initial.cells.find((c) => !c.isWater && c.biomass < 0.2);
  expect(targetCell).toBeDefined();
  if (targetCell === undefined) return;

  const stale = applySubtickDiff(initial, { type: "SUBTICK_DIFF", subtick: initial.subtick - 1 });
  expect(stale).toBe(initial);

  const next = applySubtickDiff(initial, {
    type: "SUBTICK_DIFF",
    subtick: initial.subtick + 1,
    weather: "clear",
    cellPatches: [{ h3Index: targetCell.h3Index, soilHealth: 0.72, biomass: 0.65, airPurity: 0.7 }],
    unitPatches: [{ unitId: "unit-01", latestRadio: "Meet on freq-404.", latestRadioChannel: "freq-404" }],
  });
  expect(next.subtick).toBe(initial.subtick + 1);
  expect(next.weather).toBe("clear");
  expect(next.revivedGreenHexes).toBe(initial.revivedGreenHexes + 1);
  const u1 = next.units.find((u) => u.unitId === "unit-01");
  expect(u1?.latestRadio).toBe("Meet on [PRIVATE CH-α].");
  expect(u1?.latestRadioChannel).toBe("[PRIVATE CH-α]");

  const dupTicker = applySubtickDiff(next, {
    type: "SUBTICK_DIFF",
    subtick: next.subtick + 1,
    newTicker: [
      { id: "tx-dup", epochLabel: "T+1h", text: "Ping 1", h3Index: targetCell.h3Index, severity: "info" },
      { id: "tx-dup", epochLabel: "T+1h", text: "Ping 1", h3Index: targetCell.h3Index, severity: "info" },
    ],
  });
  expect(dupTicker.ticker.filter((t) => t.id === "tx-dup")).toHaveLength(1);
});

it("applies same-subtick diffs and clears stale taskProgress when a unit becomes idle", () => {
  const initial = createDemoBootstrap();
  const sameTick = applySubtickDiff(initial, {
    type: "SUBTICK_DIFF",
    subtick: initial.subtick,
    unitPatches: [{ unitId: "unit-01", activeTask: "idle" }],
  });
  expect(sameTick.units.find((u) => u.unitId === "unit-01")?.activeTask).toBe("idle");
  expect(sameTick.units.find((u) => u.unitId === "unit-01")?.taskProgress).toBeUndefined();
});

function makeStreamHarness(): {
  sockets: WebSocketLike[];
  delays: number[];
  timers: (() => void)[];
  received: SubtickDiff[];
  stream: SpectatorDiffStream;
} {
  const sockets: WebSocketLike[] = [];
  const delays: number[] = [];
  const timers: (() => void)[] = [];
  const received: SubtickDiff[] = [];
  const stream = new SpectatorDiffStream({
    wsUrl: "wss://revirra.test/ws/spectator",
    onDiff: (d) => received.push(d),
    wsFactory: () => {
      const ws: WebSocketLike = { onopen: null, onmessage: null, onclose: null, onerror: null, close: () => undefined };
      sockets.push(ws);
      return ws;
    },
    setTimer: (fn, ms) => {
      delays.push(ms);
      timers.push(fn);
      return setTimeout(() => undefined, 0);
    },
    clearTimer: (h) => clearTimeout(h),
    baseBackoffMs: 250,
    maxBackoffMs: 1000,
  });
  return { sockets, delays, timers, received, stream };
}

it("reconnects read-only spectator WebSocket with capped exponential backoff and delivers diffs", () => {
  expect(computeBackoffMs(0, 500, 4000)).toBe(500);
  expect(computeBackoffMs(1, 500, 4000)).toBe(1000);
  expect(computeBackoffMs(4, 500, 4000)).toBe(4000);
  const { sockets, delays, timers, received, stream } = makeStreamHarness();
  stream.start();
  expect(sockets).toHaveLength(1);
  sockets[0]?.onopen?.();
  sockets[0]?.onmessage?.({ data: JSON.stringify({ type: "SUBTICK_DIFF", subtick: 700 }) });
  expect(received).toHaveLength(1);
  sockets[0]?.onmessage?.({ data: JSON.stringify({ type: "SUBTICK_DIFF", subtick: 701, diff: { type: "SUBTICK_DIFF", subtick: 701, weather: "acid_monsoon" } }) });
  expect(received[1]?.weather).toBe("acid_monsoon");
  sockets[0]?.onclose?.();
  expect(delays).toEqual([250]);
  timers[0]?.();
  expect(sockets).toHaveLength(2);
  sockets[1]?.onclose?.();
  expect(delays).toEqual([250, 500]);
  stream.stop();
});
