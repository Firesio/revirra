import { POI_TYPES, WEATHER_EVENT_KINDS } from "@revirra/kernel";
import { describe, expect, test } from "vitest";
import { formatPoi, formatWeather } from "../../app/game/display-format.js";
import { stormPatches, warningOver, weatherOver } from "../../app/game/fronts.js";
import { poiIcon } from "../../app/game/icons.js";

describe("what the kernel sends", () => {
  test("every landmark and every event has words, and landmarks have an icon", () => {
    for (const kind of POI_TYPES) {
      expect(formatPoi(kind)).toBeTruthy();
      expect(poiIcon(kind)).toBeTruthy();
    }
    for (const kind of WEATHER_EVENT_KINDS) expect(formatWeather(kind)).not.toBe("Clear");
  });

  test("a collapse is warned about and never painted as a storm", () => {
    const at = { lat: 0, lon: 0 };
    const fronts = [{ ...at, id: "e1", kind: "subsurface_collapse", radiusKm: 60, isActive: true }] as const;
    expect(stormPatches(fronts, at)).toEqual([]);
    expect(weatherOver(fronts, at)).toBe("clear");
    expect(warningOver(fronts, at)).toBe("subsurface_collapse");
  });
});
