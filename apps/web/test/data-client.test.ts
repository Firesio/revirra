import { expect, it } from "vitest";
import {
  SpectatorDiffStream,
  applySubtickDiff,
  computeBackoffMs,
  fetchSectorSnapshots,
  type WebSocketLike,
} from "../src/data-client.js";
import { createDemoBootstrap } from "./demo-sector.js";
import type { SubtickDiff } from "../src/types.js";

it("reports an unreachable sector instead of inventing one", async () => {
  const result = await fetchSectorSnapshots("https://example.invalid/cdn", "s01-sf-bay", async () =>
    Promise.resolve({ ok: false, json: () => Promise.resolve({}) }),
  );
  expect(result).toBeNull();
});

it("applies monotonic SUBTICK_DIFF patches, and ignores stale subticks", () => {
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
    cellPatches: [{ ...targetCell, groundItems: undefined, soilHealth: 0.72, biomass: 0.65, airPurity: 0.7 }],
    units: initial.units.map((u) => (u.unitId === "unit-01" ? { ...u, latestRadio: "Meet at the ford.", latestRadioChannel: "public" } : u)),
  });
  expect(next.subtick).toBe(initial.subtick + 1);
  expect(next.weather).toBe("clear");
  expect(next.revivedGreenHexes).toBe(initial.revivedGreenHexes + 1);
  const u1 = next.units.find((u) => u.unitId === "unit-01");
  expect(u1?.latestRadio).toBe("Meet at the ford.");
  expect(u1?.latestRadioChannel).toBe("public");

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

it("shows a chassis that landed and drops one that is gone, on the same sub-tick too", () => {
  const all = createDemoBootstrap();
  const [first, ...rest] = all.units;
  if (!first) return;
  const before = { ...all, units: rest };
  const landed = applySubtickDiff(before, { type: "SUBTICK_DIFF", subtick: before.subtick, units: all.units });
  expect(landed.units).toHaveLength(all.units.length);
  const lost = applySubtickDiff(landed, { type: "SUBTICK_DIFF", subtick: landed.subtick, units: rest, wrecks: [] });
  expect(lost.units.some((u) => u.unitId === first.unitId)).toBe(false);
  expect(lost.wrecks).toEqual([]);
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
