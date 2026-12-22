import type { PlanetOverview, SectorBootstrap } from "./types.js";

export type LonLat = readonly [number, number];

export const EARTH_CONTINENTS: readonly (readonly LonLat[])[] = [
  // North America
  [[-168, 66], [-145, 70], [-125, 70], [-95, 68], [-80, 62], [-62, 54], [-68, 45], [-75, 36], [-81, 25], [-90, 29], [-97, 26], [-96, 18], [-84, 10], [-92, 15], [-105, 20], [-115, 30], [-122, 37], [-125, 49], [-138, 59], [-162, 55]],
  // Greenland
  [[-55, 60], [-42, 61], [-22, 72], [-25, 81], [-55, 82], [-70, 76], [-56, 68]],
  // South America
  [[-80, 10], [-62, 10], [-50, 1], [-35, -8], [-39, -18], [-44, -23], [-53, -34], [-65, -43], [-68, -55], [-74, -50], [-71, -30], [-70, -18], [-81, -5]],
  // Europe
  [[-9, 37], [-9, 43], [-2, 48], [6, 54], [10, 58], [16, 68], [30, 70], [42, 66], [42, 46], [28, 41], [23, 38], [14, 41], [5, 43], [-4, 36]],
  // Africa
  [[-17, 15], [-16, 28], [-6, 36], [11, 37], [32, 31], [42, 13], [51, 12], [44, -2], [40, -16], [33, -27], [20, -35], [14, -22], [11, -6], [8, 4], [-8, 5], [-17, 15]],
  // Asia
  [[28, 41], [42, 46], [45, 66], [70, 72], [115, 74], [155, 68], [170, 62], [150, 54], [136, 44], [122, 38], [120, 24], [108, 20], [104, 2], [96, 16], [88, 22], [78, 8], [72, 21], [58, 22], [50, 28], [36, 36]],
  // Japan
  [[130, 31], [135, 34], [140, 36], [143, 41], [145, 44], [141, 43], [138, 37], [131, 33]],
  // Australia
  [[114, -22], [129, -14], [142, -11], [153, -26], [150, -37], [138, -36], [126, -33], [115, -34]],
  // Antarctica hint
  [[-175, -72], [-110, -70], [-60, -65], [-10, -71], [60, -68], [130, -67], [175, -72], [175, -83], [-175, -83]],
];

export function fallbackPlanetOverview(sector?: SectorBootstrap): PlanetOverview {
  const revived = sector?.revivedGreenHexes ?? 0;
  const total = Math.max(1, sector?.cells.length ?? 350);
  const structuresOnline = sector
    ? sector.cells.reduce((sum, c) => sum + c.structures.filter((s) => s.status === "OPERATIONAL").length, 0)
    : 0;
  return {
    epochIso: sector?.epochIso ?? "2427-04-12T08:00:00.000Z",
    dayNumber: 1,
    biospherePct: Number(((revived / total) * 100).toFixed(2)),
    globalAvgPh: 3.35,
    globalAvgAirPurity: 0.44,
    totalLiveUnits: sector?.units.length ?? 0,
    totalStructuresOnline: structuresOnline,
    seedheads: [
      {
        id: sector?.sectorId ?? "s01-sf-bay",
        name: "San Francisco Bay",
        region: "North America",
        lat: 37.77,
        lon: -122.42,
        status: "LIVE",
        weather: sector?.weather ?? "clear",
        unitCount: sector?.units.length ?? 4,
        structuresOnline,
        revivedHexes: revived,
        totalHexes: sector?.cells.length ?? 0,
        soilHealth: 0.14,
        airPurity: 0.44,
      },
      { id: "s02-tokyo-fuji", name: "Tokyo–Fuji Basin", region: "East Asia", lat: 35.55, lon: 139.25, status: "READY", weather: "acid_monsoon", unitCount: 0, structuresOnline: 0, revivedHexes: 0, totalHexes: 2015, soilHealth: 0.14, airPurity: 0.41 },
      { id: "s03-naples-vesuvius", name: "Naples–Vesuvius", region: "Mediterranean", lat: 40.82, lon: 14.43, status: "READY", weather: "thermal_inversion", unitCount: 0, structuresOnline: 0, revivedHexes: 0, totalHexes: 1834, soilHealth: 0.11, airPurity: 0.39 },
      { id: "s04-atacama-salars", name: "Atacama Salars", region: "South America", lat: -23.5, lon: -68.2, status: "PLANNED", weather: "clear", unitCount: 0, structuresOnline: 0, revivedHexes: 0, totalHexes: 0, soilHealth: 0.05, airPurity: 0.48 },
      { id: "s05-reykjanes-rift", name: "Reykjanes Rift", region: "North Atlantic", lat: 63.9, lon: -22.2, status: "PLANNED", weather: "clear", unitCount: 0, structuresOnline: 0, revivedHexes: 0, totalHexes: 0, soilHealth: 0.08, airPurity: 0.56 },
      { id: "s06-lake-victoria", name: "Victoria Basin", region: "East Africa", lat: -1.1, lon: 33.1, status: "PLANNED", weather: "acid_dust_front", unitCount: 0, structuresOnline: 0, revivedHexes: 0, totalHexes: 0, soilHealth: 0.16, airPurity: 0.45 },
    ],
  };
}

export function equirectToScreen(
  lon: number,
  lat: number,
  width: number,
  height: number,
): { readonly x: number; readonly y: number; readonly mapX: number; readonly mapY: number; readonly mapW: number; readonly mapH: number } {
  const mapW = Math.min(width * 0.9, height * 1.75);
  const mapH = mapW * 0.48;
  const mapX = (width - mapW) / 2;
  const mapY = (height - mapH) / 2;
  const x = mapX + ((lon + 180) / 360) * mapW;
  const y = mapY + ((90 - lat) / 180) * mapH;
  return { x, y, mapX, mapY, mapW, mapH };
}
