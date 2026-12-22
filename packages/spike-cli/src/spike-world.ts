import {
  SPIKE_DOCTRINES,
  SPIKE_UNIT_SEEDS,
  createScheduledDirectives,
  selectWeatherSchedule,
  type UnitSeedConfig,
} from "./spike-world-data.ts";
import type {
  HexCellSpec,
  HexPoiSpec,
  MaterialId,
  SpikeUnitState,
  SpikeWorldState,
} from "./types.ts";

const GRID_COLS = 10;
const GRID_ROWS = 6;
const WATER_COL = 4;
const NORTH_FORD_ROW = 1;
const SOUTH_FORD_ROW = 4;

const BASE_LAT = 37.835;
const BASE_LON = -122.46;
const LAT_STEP = -0.014;
const LON_STEP = 0.018;

export function coordToH3(q: number, r: number): string {
  const cellCode = (q * 16 + r).toString(16).padStart(2, "0");
  return `88283082${cellCode}fffff`;
}

export function hexDistance(a: HexCellSpec, b: HexCellSpec): number {
  const dq = a.q - b.q;
  const dr = a.r - b.r;
  const ds = -a.q - a.r - (-b.q - b.r);
  return Math.max(Math.abs(dq), Math.abs(dr), Math.abs(ds));
}

interface CellClassification {
  readonly biome: string;
  readonly isWater: boolean;
  readonly fordableRuin: boolean;
  readonly elevationM: number;
  readonly poi: HexPoiSpec | null;
  readonly resources: Partial<Record<MaterialId, number>>;
  readonly geothermalIndex: number;
  readonly waterAvailability: number;
  readonly urbanRuinDensity: number;
}

function makeClassification(
  biome: string,
  elevationM: number,
  poi: HexPoiSpec | null,
  resources: Partial<Record<MaterialId, number>>,
  opts?: {
    isWater?: boolean;
    fordableRuin?: boolean;
    geo?: number;
    water?: number;
    urban?: number;
  },
): CellClassification {
  return {
    biome,
    isWater: opts?.isWater ?? false,
    fordableRuin: opts?.fordableRuin ?? false,
    elevationM,
    poi,
    resources,
    geothermalIndex: opts?.geo ?? 0.04,
    waterAvailability: opts?.water ?? 0.2,
    urbanRuinDensity: opts?.urban ?? 0.4,
  };
}

function classifyWaterCell(r: number): CellClassification {
  if (r === NORTH_FORD_ROW) {
    const poi: HexPoiSpec = { type: "fordable_ruin", id: "poi-ford-north", label: "North Bridge Pilings Ford" };
    return makeClassification("collapsed_bridge_ford", 4, poi, { scrap_steel: 180, aggregate: 160 }, { isWater: true, fordableRuin: true, geo: 0.02, water: 0.15, urban: 0.55 });
  }
  if (r === SOUTH_FORD_ROW) {
    const poi: HexPoiSpec = { type: "fordable_ruin", id: "poi-ford-south", label: "South Bay Span Ford" };
    return makeClassification("collapsed_bridge_ford", 3, poi, { scrap_steel: 200, aggregate: 140 }, { isWater: true, fordableRuin: true, geo: 0.02, water: 0.15, urban: 0.6 });
  }
  return makeClassification("deep_bay_channel", -18, null, {}, { isWater: true, fordableRuin: false, geo: 0.01, water: 0.05, urban: 0.0 });
}

function classifyNamedLandmark(q: number, r: number): CellClassification | null {
  if (q === 3 && r === 2) {
    const poi: HexPoiSpec = {
      type: "bio_vault",
      id: "poi-bio-vault-01",
      label: "Subterranean Bio-Vault Alpha",
      intactCryoCore: true,
      cryoCoreKwh: 4.5,
      bioSamplesRemaining: 6,
      cryoStrippedAtHour: null,
    };
    return makeClassification("subterranean_vault_basin", 22, poi, { scrap_steel: 120, bio_sample: 6 }, { geo: 0.05, water: 0.3, urban: 0.45 });
  }
  if (q === 6 && r === 0) {
    const poi: HexPoiSpec = { type: "geothermal_vent", id: "poi-geothermal-north", label: "North Basin Geothermal Vent" };
    return makeClassification("north_geothermal_fissure", 84, poi, { aggregate: 420, scrap_steel: 180, copper: 45 }, { geo: 0.92, water: 0.35, urban: 0.2 });
  }
  if (q === 7 && r === 1) {
    const poi: HexPoiSpec = { type: "clean_spring", id: "poi-spring-north", label: "Filtered Faultline Spring" };
    return makeClassification("north_clean_spring", 68, poi, { fresh_water: 520, aggregate: 220 }, { geo: 0.18, water: 0.9, urban: 0.12 });
  }
  if ((q === 2 && r === 5) || (q === 3 && r === 5)) {
    const idx = q === 2 ? "01" : "02";
    const poi: HexPoiSpec = {
      type: "tech_ruin",
      id: `poi-tech-ruin-${idx}`,
      label: `South Silicon Cleanroom Ruin ${idx}`,
      blackBoxNote: `Archive recorder log: intact Bio-Vault Alpha at ${coordToH3(3, 2)}; North Vent at ${coordToH3(6, 0)}.`,
    };
    return makeClassification("south_cleanroom_ruin", 16, poi, { precision_parts: 2, silicon_waste: 210, copper: 165, scrap_steel: 320 }, { water: 0.22, urban: 0.88 });
  }
  return null;
}

function classifyClusterCell(q: number, r: number): CellClassification {
  if (q <= 1 && r >= 1 && r <= 3) {
    const poi: HexPoiSpec | null =
      q === 1 && r === 2
        ? { type: "alkaline_ridge", id: "poi-alkaline-west", label: "Serpentine Alkaline Outcrop" }
        : null;
    return makeClassification("west_alkaline_ridge", 105 + r * 12, poi, { neutralizer_chem: 280, aggregate: 360, scrap_steel: 70 }, { geo: 0.03, water: 0.18, urban: 0.1 });
  }
  if (q >= 6 && q <= 8 && r >= 2 && r <= 4) {
    const poi: HexPoiSpec | null =
      q === 6 && r === 3
        ? { type: "refinery_slag", id: "poi-refinery-east", label: "East Petrochemical Slag Yard" }
        : null;
    return makeClassification("east_refinery_slag", 28 + (q - 6) * 8, poi, { carbon_slag: 420, scrap_steel: 280, copper: 45, aggregate: 180 }, { geo: 0.06, water: 0.14, urban: 0.72 });
  }
  if (r >= 4 && q <= 3) {
    const poi: HexPoiSpec | null =
      q === 1 && r === 4
        ? {
            type: "black_box",
            id: "poi-blackbox-south",
            label: "Substation Telemetry Recorder",
            blackBoxNote: `Meteorological archive: 36h Acid Dust Fronts cut PV 90%; clean parts cached at ${coordToH3(2, 5)}.`,
          }
        : null;
    return makeClassification("south_copper_corridor", 18, poi, { copper: 180, scrap_steel: 260, silicon_waste: 110, aggregate: 140 }, { water: 0.22, urban: 0.78 });
  }
  return makeClassification("sulfate_hardpan_ruin", 32 + ((q * 7 + r * 11) % 35), null, { scrap_steel: 190, aggregate: 240, copper: 30 }, { geo: 0.05, urban: 0.42 });
}

function buildHexCell(q: number, r: number): HexCellSpec {
  const c =
    q === WATER_COL
      ? classifyWaterCell(r)
      : (classifyNamedLandmark(q, r) ?? classifyClusterCell(q, r));
  return {
    h3Index: coordToH3(q, r),
    q,
    r,
    lat: Number((BASE_LAT + r * LAT_STEP + (q % 2) * 0.004).toFixed(4)),
    lon: Number((BASE_LON + q * LON_STEP).toFixed(4)),
    elevationM: c.elevationM,
    biome: c.biome,
    isWater: c.isWater,
    fordableRuin: c.fordableRuin,
    sunlightIndex: c.isWater ? 0.65 : 0.72,
    windIndex: q <= 2 || q >= 7 ? 0.74 : 0.58,
    geothermalIndex: c.geothermalIndex,
    waterAvailability: c.waterAvailability,
    urbanRuinDensity: c.urbanRuinDensity,
    poi: c.poi,
    resources: { ...c.resources },
    revival: {
      soilHealth: c.biome === "north_clean_spring" ? 0.34 : 0.14,
      biomass: 0.02,
      airPurity: c.biome === "east_refinery_slag" ? 0.38 : 0.56,
    },
    occupiedByUnitId: null,
    discoveredBy: null,
  };
}

function buildSpikeUnit(cfg: UnitSeedConfig): SpikeUnitState {
  return {
    unitId: cfg.unitId,
    serialNumber: cfg.serialNumber,
    callsign: cfg.callsign,
    sponsorOperatorTag: cfg.sponsorOperatorTag,
    loadout: cfg.loadout,
    orders: SPIKE_DOCTRINES[cfg.doctrine],
    lifecycleState: "ACTIVE",
    h3Index: coordToH3(cfg.startQ, cfg.startR),
    batteryKwh: 11.4,
    batteryMaxKwh: 12.0,
    hullPct: 100,
    dryMassKg: 380,
    cargoCapacityKg: cfg.loadout === "HAULER" ? 320 : 150,
    cargoKg: 0,
    subsystems: { power: 1, drive: 1, manipulator: 1, sensors: 1, radio: 1, thermal: 1 },
    inventory: { ...cfg.startInventory },
    activeTask: null,
    taskQueue: [],
    standingOrders: [],
    nvramLog: "",
    contactsLedger: {},
    rfInbox: [],
    pendingDirectives: [],
    pendingDeltaEvents: ["Drop-pod touchdown nominal. Local terrain telemetry online."],
    lastWakeSubtick: -20,
    turnsUsed: 0,
    dailyTurnsCap: 80,
    jammedUntilSubtick: 0,
  };
}

function buildWorldGrid(): { cells: Record<string, HexCellSpec>; hexOrder: string[] } {
  const cells: Record<string, HexCellSpec> = {};
  const hexOrder: string[] = [];
  for (let r = 0; r < GRID_ROWS; r += 1) {
    for (let q = 0; q < GRID_COLS; q += 1) {
      const cell = buildHexCell(q, r);
      cells[cell.h3Index] = cell;
      hexOrder.push(cell.h3Index);
    }
  }
  return { cells, hexOrder };
}

function spawnInitialUnits(cells: Record<string, HexCellSpec>): {
  units: Record<string, SpikeUnitState>;
  unitOrder: string[];
} {
  const units: Record<string, SpikeUnitState> = {};
  const unitOrder: string[] = [];
  for (const cfg of SPIKE_UNIT_SEEDS) {
    const unit = buildSpikeUnit(cfg);
    units[unit.unitId] = unit;
    unitOrder.push(unit.unitId);
    const cell = cells[unit.h3Index];
    if (cell !== undefined && cell.discoveredBy === null) {
      cell.discoveredBy = unit.unitId;
    }
  }
  return { units, unitOrder };
}

export function createSpikeWorld(seed = 2427, durationHours = 48): SpikeWorldState {
  const { cells, hexOrder } = buildWorldGrid();
  const { units, unitOrder } = spawnInitialUnits(cells);
  return {
    seed,
    rngState: seed | 0,
    subtick: 0,
    epochStartIso: "2427-04-12T08:00:00Z",
    weather: {
      kind: "clear",
      activeEventId: null,
      precursorActive: false,
      solarMultiplier: 1.0,
      purgeMultiplier: 1.0,
      windDeg: 270,
      windSpeedMs: 8.5,
    },
    scheduledWeather: selectWeatherSchedule(durationHours),
    scheduledDirectives: createScheduledDirectives(coordToH3),
    deliveredDirectiveIds: [],
    cells,
    hexOrder,
    units,
    unitOrder,
    structures: {},
    wrecks: {},
    nextIdCounter: 1,
  };
}
