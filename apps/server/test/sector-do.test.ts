import { expect, test } from "vitest";
import { SUBTICK_INTERVAL_MS, nextUtcDayMs } from "../src/sector/alarm-mux.ts";
import { FakeHibernatableWebSocket } from "./fakes.ts";
import { START_MS, bootSector } from "./world-fixtures.ts";

async function status(sector: ReturnType<typeof bootSector>["sector"]): Promise<unknown> {
  return (await sector.fetch(new Request("https://sector.internal/status"))).json();
}

test("SectorDO publishes R2 snapshots on first boot, self-heals lost alarms and sleeps once uplinks go silent", async () => {
  const { sector, clock, doState, r2 } = bootSector();
  expect(await status(sector)).toMatchObject({ mode: "IDLE_SLEEP", units: 2 });
  expect(r2.objects.has("snapshots/s01-sf-bay/bootstrap.json")).toBe(true);

  const spectator = new FakeHibernatableWebSocket();
  await sector.handleSpectatorUpgrade(spectator);
  expect(spectator.deserializeAttachment()).toEqual({ cursor_subtick: 0 });
  expect(doState.alarmMs).toBe(START_MS + SUBTICK_INTERVAL_MS);

  // Simulate a lost alarm: the next request must re-arm it.
  doState.alarmMs = null;
  await status(sector);
  expect(doState.alarmMs).toBe(START_MS + SUBTICK_INTERVAL_MS);

  // No agent spoke for 11 minutes: every chassis seals and the sector sleeps until the UTC rollover.
  clock.ms += 11 * 60_000;
  await sector.alarm();
  expect(doState.alarmMs).toBe(nextUtcDayMs(clock.ms));
  expect(await status(sector)).toMatchObject({ mode: "IDLE_SLEEP" });
  expect(spectator.sent.length).toBe(1);
});
