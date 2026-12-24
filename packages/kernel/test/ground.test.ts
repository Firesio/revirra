/** What lies in untouched ground: every district has plenty of one kind of salvage and only traces of the others. */

import { expect, test } from "vitest";
import { buildGroundCell, pickRecordedPlace, placesAround, reliefOver, type GroundSample, type HexCell, type HexPoi } from "../src/index";
import { estimateTask } from "../src/commands/estimates";
import { CATALOGUE, H3_CENTER, createFixtureWorld, makeCell, makeUnit } from "./fixtures";

const CITY: GroundSample = { elevationM: 60, isLand: true, isLake: false, isRiver: false, urbanShare: 1, aridity: 0.4, geothermal: 0 };
/** Six neighbours round one H3 resolution 5 cell: they differ in one digit. */
const DISTRICTS = ["871f980", "871f984", "871f988", "871f98c", "871f990", "871f994", "871f998"];
const SALVAGE = ["scrap_steel", "copper", "silicon_waste"] as const;

const cellOf = (h3Index: string): HexCell => buildGroundCell(7, { h3Index, lat: 45, lon: 9.7, neighbors: [], regionH3: "831f99fffffffff" }, CITY, 0);
/** What a city cell holds at least of the kind its district is rich in; steel lies about in small amounts everywhere (D-73). */
const PLENTY_KG = { scrap_steel: 400, copper: 40, silicon_waste: 40 };
const rich = (cell: HexCell): string[] => SALVAGE.filter((m) => (cell.resources[m] ?? 0) >= PLENTY_KG[m]);

test("one district, one kind of salvage", () => {
  for (const district of DISTRICTS) {
    const kinds = ["00", "01", "14", "23"].map((digits) => rich(cellOf(`${district}${digits}ffffff`)));
    expect(new Set(kinds.map(String)).size).toBe(1);
    expect(kinds[0]).toHaveLength(1);
  }
});

test("other districts have what one lacks, and rock and water lie everywhere", () => {
  const cells = DISTRICTS.map((district) => cellOf(`${district}00ffffff`));
  expect(new Set(cells.flatMap(rich))).toEqual(new Set(SALVAGE));
  for (const cell of cells) expect(Math.min(cell.resources.aggregate ?? 0, cell.resources.fresh_water ?? 0)).toBeGreaterThan(0);
});

test("the deeper a deposit is dug, the longer and dearer each load", () => {
  const estimate = (gone: number) => {
    const world = createFixtureWorld([makeUnit("u", "U-1", H3_CENTER, "EXTRACTOR")]);
    Object.assign(world.cells[H3_CENTER]!, { resources: { scrap_steel: 400 }, dug: { scrap_steel: gone } });
    return estimateTask(world, world.agents.u!, { tool: "extract", material: "scrap_steel", targetKg: 100, mode: "selective" }, CATALOGUE);
  };
  expect(estimate(400).kwh / estimate(0).kwh).toBeCloseTo(1 + CATALOGUE.ground.depthEffort / 2, 1);
  expect(estimate(400).minutes).toBeGreaterThan(1.8 * estimate(0).minutes);
});

test("a recorder names the nearest vault that is too far to stumble on, else another place", () => {
  const at = (h3: string, km: number, type: HexPoi["type"]): HexCell => makeCell(h3, { lat: 37.8 + km / 111.2, poi: { type } });
  const box = makeCell(H3_CENTER);
  const near = at("near", 3, "bio_vault"); const ridge = at("ridge", 12, "alkaline_ridge");
  expect(pickRecordedPlace(box, [near, ridge, at("far", 30, "bio_vault"), at("vault", 20, "bio_vault")])).toMatchObject({ h3Index: "vault", kind: "bio_vault" });
  expect(pickRecordedPlace(box, [near, ridge])).toMatchObject({ h3Index: "ridge" });
  expect(pickRecordedPlace(box, [near])).toBeNull();
});

test("height over the land around is told apart from height above the sea, and a hill catches more wind", () => {
  expect(placesAround({ lat: 45, lon: 9 }).length).toBeGreaterThan(12);
  expect(reliefOver(1640, [1600, 1600, 1590, 1610, 1700])).toBe(40);
  expect(reliefOver(12, [-3000, -3000, -3000, 5])).toBe(12);
  expect(reliefOver(1590, [1600, 1600, 1610])).toBe(-10);
  // On an even slope every place is as high as the land around it.
  expect(reliefOver(100, placesAround({ lat: 0, lon: 0 }).map(({ lat }) => 100 + lat * 2000))).toBe(0);
  const windAtHeight = (reliefM: number): number => buildGroundCell(7, { h3Index: `${DISTRICTS[0] ?? ""}00ffffff`, lat: 45, lon: 9.7, neighbors: [], regionH3: "831f99fffffffff" }, CITY, reliefM).windIndex;
  // A crest is worth several times the flat, a low rise hardly more than it, a hollow less.
  expect(windAtHeight(45)).toBeGreaterThan(windAtHeight(0) * 2.5);
  expect(windAtHeight(10)).toBeLessThan(windAtHeight(0) * 1.5);
  expect(windAtHeight(-45)).toBeLessThan(windAtHeight(0));
});
