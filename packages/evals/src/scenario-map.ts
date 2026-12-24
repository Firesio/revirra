/**
 * The ground of the experiment: a 10 by 6 patch of real H3 cells with a water barrier, two fords,
 * separated resource clusters and one Bio-Vault. Ordinary kernel cells, laid out by hand.
 */

import type { HexCell, HexPoi, MaterialRecord } from "@revirra/kernel";
import { cellToLocalIj, latLngToCell, localIjToCell } from "h3-js";
import { siteOf } from "./game.ts";

const GRID_COLS = 10;
const GRID_ROWS = 6;
const WATER_COL = 4;
const NORTH_FORD_ROW = 1;
const SOUTH_FORD_ROW = 4;

const ORIGIN = latLngToCell(37.835, -122.46, 7);
const ORIGIN_IJ = cellToLocalIj(ORIGIN, ORIGIN);

/** The cell at column `q`, row `r`. */
export function cellId(q: number, r: number): string {
  return localIjToCell(ORIGIN, { i: ORIGIN_IJ.i + q, j: ORIGIN_IJ.j + r });
}

interface Terrain {
  readonly biome: string;
  readonly elevationM: number;
  readonly resources: MaterialRecord;
  readonly poi?: HexPoi;
  readonly isWater?: boolean;
  readonly fordableRuin?: boolean;
  readonly geo?: number;
  readonly water?: number;
  readonly urban?: number;
  readonly soil?: number;
  readonly air?: number;
}

function waterCell(r: number): Terrain {
  if (r === NORTH_FORD_ROW || r === SOUTH_FORD_ROW) {
    const resources = r === NORTH_FORD_ROW ? { scrap_steel: 180, aggregate: 160 } : { scrap_steel: 200, aggregate: 140 };
    return { biome: "collapsed_bridge_ford", elevationM: 3, resources, isWater: true, fordableRuin: true, water: 0.15, urban: 0.55 };
  }
  return { biome: "deep_bay_channel", elevationM: -18, resources: {}, isWater: true, water: 0.05, urban: 0 };
}

const TECH_RUIN: Terrain = {
  biome: "south_cleanroom_ruin",
  elevationM: 16,
  resources: { silicon_waste: 210, copper: 165, scrap_steel: 320 },
  poi: { type: "tech_ruin", precisionPartsCache: 2 },
  urban: 0.88,
};

const LANDMARKS: Readonly<Record<string, Terrain>> = {
  "3,2": {
    biome: "subterranean_vault_basin", elevationM: 22, resources: { scrap_steel: 120, seed_moss: 6 }, water: 0.3,
    poi: { type: "bio_vault", intactCryoCore: true, bioSamplesRemaining: 6 },
  },
  "6,0": { biome: "north_geothermal_fissure", elevationM: 84, resources: { aggregate: 420, scrap_steel: 180, copper: 45 }, poi: { type: "geothermal_vent" }, geo: 0.92 },
  "7,1": { biome: "north_clean_spring", elevationM: 68, resources: { fresh_water: 520, aggregate: 220 }, poi: { type: "clean_spring" }, water: 0.9, soil: 0.34 },
  "2,5": TECH_RUIN,
  "3,5": TECH_RUIN,
};

function alkalineRidge(q: number, r: number): Terrain {
  const resources = { neutralizer_chem: 280, aggregate: 360, scrap_steel: 70 };
  const outcrop: HexPoi | undefined = q === 1 && r === 2 ? { type: "alkaline_ridge" } : undefined;
  return { biome: "west_alkaline_ridge", elevationM: 105 + r * 12, resources, ...(outcrop ? { poi: outcrop } : {}), urban: 0.1 };
}

function slagYard(q: number, r: number): Terrain {
  const resources = { carbon_slag: 420, scrap_steel: 280, copper: 45, aggregate: 180 };
  const yard: HexPoi | undefined = q === 6 && r === 3 ? { type: "refinery_slag" } : undefined;
  return { biome: "east_refinery_slag", elevationM: 28 + (q - 6) * 8, resources, ...(yard ? { poi: yard } : {}), air: 0.38, urban: 0.72 };
}

function copperCorridor(q: number, r: number): Terrain {
  const resources = { copper: 180, scrap_steel: 260, silicon_waste: 110, aggregate: 140 };
  const recorder: HexPoi | undefined =
    q === 1 && r === 4
      ? { type: "black_box", blackBoxId: "substation", blackBoxSummary: "Meteorological archive: long Acid Dust Fronts cut solar output by 90%" }
      : undefined;
  return { biome: "south_copper_corridor", elevationM: 18, resources, ...(recorder ? { poi: recorder } : {}), urban: 0.78 };
}

function terrainAt(q: number, r: number): Terrain {
  if (q === WATER_COL) return waterCell(r);
  const landmark = LANDMARKS[`${String(q)},${String(r)}`];
  if (landmark) return landmark;
  if (q <= 1 && r >= 1 && r <= 3) return alkalineRidge(q, r);
  if (q >= 6 && q <= 8 && r >= 2 && r <= 4) return slagYard(q, r);
  if (r >= 4 && q <= 3) return copperCorridor(q, r);
  return { biome: "sulfate_hardpan_ruin", elevationM: 32 + ((q * 7 + r * 11) % 35), resources: { scrap_steel: 190, aggregate: 240, copper: 30 } };
}

function buildCell(q: number, r: number, patch: ReadonlySet<string>): HexCell {
  const t = terrainAt(q, r);
  const site = siteOf(cellId(q, r));
  const airPurity = t.air ?? 0.56;
  return {
    ...site,
    neighbors: site.neighbors.filter((n) => patch.has(n)),
    elevationM: t.elevationM,
    reliefM: 0,
    biome: t.biome,
    isWater: t.isWater ?? false,
    fordableRuin: t.fordableRuin ?? false,
    ambientAir: airPurity,
    sunlightIndex: t.isWater ? 0.65 : 0.72,
    windIndex: q <= 2 || q >= 7 ? 0.74 : 0.58,
    geothermalIndex: t.geo ?? 0.04,
    waterAvailability: t.water ?? 0.2,
    urbanRuinDensity: t.urban ?? 0.4,
    poi: t.poi ? { ...t.poi } : null,
    resources: { ...t.resources },
    groundItems: {},
    revivalMetrics: { soilHealth: t.soil ?? 0.14, biomass: 0.02, airPurity },
    tailingsLoad: 0,
    busBufferKwh: 0,
    occupiedByUnitId: null,
    isGreenHex: false,
  };
}

export function buildScenarioCells(): HexCell[] {
  const grid = Array.from({ length: GRID_COLS * GRID_ROWS }, (_, i) => [i % GRID_COLS, Math.floor(i / GRID_COLS)] as const);
  const patch = new Set(grid.map(([q, r]) => cellId(q, r)));
  return grid.map(([q, r]) => buildCell(q, r, patch));
}
