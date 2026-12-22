import {
  DEFAULT_CATALOGUE,
  createAgentUnit,
  createInitialWorld,
  stepKernel,
  type ActiveWorldEvent,
  type AgentUnit,
  type GeoArea,
  type HexCell,
  type StructureInstance,
  type ToolCallInput,
  type WorldState,
} from "../src/index";

export const CATALOGUE = DEFAULT_CATALOGUE;

export const H3_WEST = "8828308281fffff";
export const H3_CENTER = "8828308283fffff";
export const H3_EAST = "8828308285fffff";
export const H3_SOUTH_WATER = "8828308287fffff";
export const H3_SOUTH_FORD = "8828308289fffff";
export const H3_NORTH = "882830828bfffff";

/** The fixture ground is one region, close enough to Greenwich that UTC and local solar time agree. */
const REGION = "832830fffffffff";

/** A front that covers the whole fixture. */
export const OVERHEAD: GeoArea = { lat: 37.8, lon: -0.4, radiusKm: 200 };

export function makeCell(h3Index: string, overrides: Partial<HexCell> = {}): HexCell {
  return {
    h3Index,
    lat: 37.8,
    lon: -0.4,
    elevationM: 20,
    biome: "urban_slag",
    isWater: false,
    fordableRuin: false,
    neighbors: [],
    regionH3: REGION,
    ambientAir: 0.62,
    sunlightIndex: 0.85,
    windIndex: 0.65,
    geothermalIndex: 0.05,
    waterAvailability: 0.4,
    urbanRuinDensity: 0.5,
    poi: null,
    resources: { scrap_steel: 500, copper: 100, carbon_slag: 200 },
    groundItems: {},
    revivalMetrics: { soilHealth: 0.25, biomass: 0.0, airPurity: 0.62 },
    tailingsLoad: 0,
    busBufferKwh: 0,
    occupiedByUnitId: null,
    isGreenHex: false,
    ...overrides,
  };
}

export function buildStandardFixtureCells(): HexCell[] {
  const land: HexCell[] = [
    makeCell(H3_WEST, { lat: 37.8, lon: -0.42, elevationM: 60, neighbors: [H3_CENTER] }),
    makeCell(H3_CENTER, {
      lat: 37.8,
      lon: -0.4,
      elevationM: 30,
      neighbors: [H3_WEST, H3_EAST, H3_SOUTH_WATER, H3_SOUTH_FORD, H3_NORTH],
    }),
    makeCell(H3_EAST, { lat: 37.8, lon: -0.38, elevationM: 10, neighbors: [H3_CENTER] }),
    makeCell(H3_NORTH, {
      lat: 37.81,
      lon: -0.4,
      elevationM: 45,
      geothermalIndex: 0.9,
      neighbors: [H3_CENTER],
    }),
  ];
  const water: HexCell[] = [
    makeCell(H3_SOUTH_WATER, {
      lat: 37.79,
      lon: -0.4,
      elevationM: 0,
      isWater: true,
      neighbors: [H3_CENTER],
    }),
    makeCell(H3_SOUTH_FORD, {
      lat: 37.79,
      lon: -0.39,
      elevationM: 2,
      isWater: true,
      fordableRuin: true,
      neighbors: [H3_CENTER],
    }),
  ];
  return [...land, ...water];
}

export function makeUnit(
  agentId: string,
  callsign: string,
  h3Index = H3_CENTER,
  loadout: "EXTRACTOR" | "HAULER" | "BUILDER" | "SURVEYOR" = "BUILDER",
  nodeId?: string,
): AgentUnit {
  return createAgentUnit({
    agentId,
    nodeId: nodeId ?? `node-${agentId}`,
    serialNumber: `OF-${agentId.toUpperCase()}`,
    callsign,
    sponsorOperatorTag: "Volunteer Operator #482 // Ceres Relay",
    modelId: "link:test",
    loadout,
    h3Index,
    catalogue: DEFAULT_CATALOGUE,
    orders: {
      hardConstraints: ["Preserve chassis above 15% battery."],
      priorities: ["Establish green biosphere corridor."],
    },
  });
}

export function createFixtureWorld(
  agents: readonly AgentUnit[],
  activeEvents: readonly ActiveWorldEvent[] = [],
  seed = 42,
): WorldState {
  return createInitialWorld({
    seed,
    startEpochMin: 360,
    startRealTimeMs: 1_000_000,
    cells: buildStandardFixtureCells(),
    agents,
    activeEvents,
  });
}

export function makeOperationalStructure(
  state: WorldState,
  overrides: Partial<StructureInstance> &
    Pick<StructureInstance, "structureId" | "template" | "ownerAgentId" | "ownerNodeId" | "h3Index">,
): StructureInstance {
  const s: StructureInstance = {
    tier: 1,
    allowedNodes: [],
    integrityPct: 100,
    status: "OPERATIONAL",
    buildStagesTotal: 2,
    buildStagesDone: 2,
    buildProgressMin: 30,
    buildTotalMin: 30,
    materialCostPaid: {},
    locked: false,
    storedKwh: 0,
    storageInventory: {},
    activeBurnFuel: null,
    seedBedSeeded: false,
    offshootProgressHours: 0,
    ...overrides,
  };
  state.structures[s.structureId] = s;
  return s;
}

export function runBatch(
  state: WorldState,
  agentId: string,
  nowMs: number,
  toolCalls: readonly ToolCallInput[],
) {
  return stepKernel(
    state,
    { type: "COMMAND_BATCH", agentId, nowMs, toolCalls },
    DEFAULT_CATALOGUE,
  );
}

export function advanceSubticks(
  initial: WorldState,
  count: number,
  startNowMs = 1_000_000,
): { state: WorldState; nowMs: number } {
  let state = initial;
  let nowMs = startNowMs;
  for (let i = 0; i < count; i += 1) {
    nowMs += 15_000;
    state = stepKernel(state, { type: "SUBTICK", nowMs }, DEFAULT_CATALOGUE).state;
  }
  return { state, nowMs };
}
