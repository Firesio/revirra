import { readFileSync } from "node:fs";
import { describe, expect, test } from "vitest";
import { dayNumber, describePoint, headingFor, scaleBar } from "../../app/game/heading.js";
import { formatGround, humanizeAgentText } from "../../app/game/display-format.js";
import { driftedFront, stormPatches, weatherOver } from "../../app/game/fronts.js";
import { makeView } from "../../app/game/camera.js";
import { bankBox, fogHeightKm, fogSeed } from "../../app/game/overlay/fog.js";
import { namesNear, nearestSettlement, NO_NAMES, parseNames, searchSettlements } from "../../app/game/place-names.js";
import { dayPartAt, solarClock } from "../../app/game/sun.js";
import { cell } from "./samples.js";

const raw: unknown = JSON.parse(readFileSync(new URL("../../public/earth/v1/names.web.json", import.meta.url), "utf8"));
const names = parseNames(raw);

describe("where on Earth", () => {
  test("the page's list says what the server's list says", () => {
    const rows: unknown = JSON.parse(readFileSync(new URL("../../public/earth/v1/names.json", import.meta.url), "utf8"));
    const places: unknown = typeof rows === "object" && rows !== null ? Reflect.get(rows, "places") : [];
    expect(names.settlements.map((s) => [s.name, s.region, s.lat, s.lon, s.population])).toEqual(places);
  });

  test("the heading gets finer on the way down", () => {
    const lima = { lat: -12.05, lon: -77.04 };
    expect(headingFor(names, { ...lima, distKm: 20_000 })).toEqual({ region: null, place: null });
    expect(headingFor(names, { ...lima, distKm: 2600 })).toEqual({ region: "South America", place: null });
    expect(headingFor(names, { ...lima, distKm: 40 })).toEqual({ region: "South America", place: "Lima" });
    expect(headingFor(names, { lat: -30, lon: -120, distKm: 3000 }, false).region).toBe("Open ocean");
  });

  test("any point can be put into words", () => {
    expect(describePoint(names, { lat: -12.05, lon: -77.04 })).toBe("Lima, South America");
    expect(describePoint(names, { lat: 23, lon: 5 })).toMatch(/^\d+ km [NESW]{1,2} of .+, .+Africa$/);
    expect(describePoint(NO_NAMES, { lat: 0, lon: 0 })).toBe("this spot");
    expect(nearestSettlement(names, { lat: -50, lon: -140 })).toBeNull();
  });

  test("search forgives accents and starts with the largest", () => {
    expect(searchSettlements(names, "sao paulo")[0]?.name).toBe("São Paulo");
    expect(searchSettlements(names, "x")).toEqual([]);
  });

  test("names thin out with distance and none appears twice", () => {
    const far = namesNear(names, { lat: 50, lon: -95 }, 19_000, 40).map((n) => n.text);
    expect(new Set(far).size).toBe(far.length);
    expect(namesNear(names, { lat: 48.8, lon: 2.3 }, 19_000, 40).some((n) => n.kind === "settlement")).toBe(false);
  });
});

describe("fog", () => {
  test("a bank of fog creeps on between two updates, other fronts stay", () => {
    const fog = { id: "f", kind: "acid_fog" as const, lat: 0, lon: 179.99, radiusKm: 3, isActive: true, towardDeg: 90, kmPerHour: 2 };
    const later = driftedFront(fog, 90);
    expect(later.lat).toBeCloseTo(0, 6);
    expect(later.lon).toBeCloseTo(-179.983, 2);
    const storm = { id: "s", kind: "acid_monsoon" as const, lat: 1, lon: 2, radiusKm: 9, isActive: true };
    expect(driftedFront(storm, 90)).toEqual(storm);
  });

  test("fog is painted only where a bank is in sight and large enough to have a shape", () => {
    const bank = { id: "fog_1", kind: "acid_fog" as const, lat: 45, lon: 9, radiusKm: 4, isActive: true, towardDeg: 30, kmPerHour: 2 };
    const box = bankBox(makeView({ lat: 45, lon: 9, distKm: 40 }, 1000, 800), bank);
    expect(box && box.x < 500 && box.x + box.w > 500 && box.y < 400 && box.y + box.h > 400).toBe(true);
    expect(bankBox(makeView({ lat: 45, lon: 9, distKm: 9000 }, 1000, 800), bank)).toBeNull();
    expect(bankBox(makeView({ lat: 45, lon: 12, distKm: 40 }, 1000, 800), bank)).toBeNull();
    expect(bankBox(makeView({ lat: -45, lon: -171, distKm: 40 }, 1000, 800), bank)).toBeNull();
    expect(fogHeightKm(4)).toBeLessThan(4);
    expect(fogSeed("fog_1")).not.toBe(fogSeed("fog_2"));
  });
});

describe("time, weather and scale", () => {
  test("noon follows the sun around the globe", () => {
    expect(solarClock(240, 0).slice(0, 3)).toMatch(/1[12]:/);
    expect(dayPartAt(240, { lat: 0, lon: 0 })).toBe("Day");
    expect(dayPartAt(240, { lat: 0, lon: 180 })).toBe("Night");
    // The world woke at 08:00 UTC: its first day has sixteen hours left.
    expect([dayNumber(0), dayNumber(959), dayNumber(960), dayNumber(2400)]).toEqual([1, 1, 2, 3]);
  });

  test("weather reaches as far as the front does", () => {
    const front = { id: "f", kind: "acid_monsoon" as const, lat: 10, lon: 80, radiusKm: 400, isActive: true };
    expect(weatherOver([front], { lat: 11, lon: 81 })).toBe("acid_monsoon");
    expect(weatherOver([front], { lat: 30, lon: 81 })).toBe("clear");
    expect(stormPatches([{ ...front, isActive: false }], front).length).toBeLessThanOrEqual(1);
  });

  test("the scale bar has a round length that fits", () => {
    expect(scaleBar(0.02, 110)).toEqual({ label: "2 km", px: 100 });
    expect(scaleBar(8, 110).label).toBe("500 km");
    expect(scaleBar(0.005, 110)).toEqual({ label: "500 m", px: 100 });
  });

  test("no cell id or tool name reaches the viewer", () => {
    const shown = `${formatGround(cell("877a6e51cffffff", 0, 0))} ${humanizeAgentText("Heading to h3:877a6e51cffffff")}`;
    expect(shown).not.toMatch(/877a6e|h3:/);
  });
});
