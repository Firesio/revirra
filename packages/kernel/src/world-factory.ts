import { maskSponsorOperatorTag, sanitizeNodeId } from "./helpers/state-utils";
import { normalizeSeed } from "./prng";
import { FIRST_FRONT_DELAY_MIN } from "./systems/weather-scheduler";
import type {
  ActiveWorldEvent,
  AgentId,
  AgentUnit,
  CatalogueData,
  ChassisState,
  H3Index,
  HexCell,
  LoadoutId,
  MissionOrders,
  WorldState,
} from "./types/index";

export interface InitialWorldConfig {
  readonly sectorId: string;
  readonly seed: number;
  readonly startEpochMin?: number;
  readonly startRealTimeMs?: number;
  readonly windDirectionDeg?: number;
  readonly windSpeedMs?: number;
  readonly cells: readonly HexCell[];
  readonly landingCorridorH3: H3Index;
  readonly agents?: readonly AgentUnit[];
  readonly activeEvents?: readonly ActiveWorldEvent[];
}

export function createInitialWorld(config: InitialWorldConfig): WorldState {
  const cells: Record<H3Index, HexCell> = {};
  for (const cell of config.cells) {
    cells[cell.h3Index] = structuredClone(cell);
  }
  const agents: Record<AgentId, AgentUnit> = {};
  for (const agent of config.agents ?? []) {
    agents[agent.agentId] = structuredClone(agent);
  }
  return {
    sectorId: config.sectorId,
    seed: config.seed,
    rngState: normalizeSeed(config.seed),
    clock: {
      epochMin: config.startEpochMin ?? 0,
      realTimeMs: config.startRealTimeMs ?? 0,
      subtickCount: 0,
      windDirectionDeg: config.windDirectionDeg ?? 90,
      windSpeedMs: config.windSpeedMs ?? 7.5,
      solarAngleDeg: 30,
    },
    cells,
    agents,
    structures: {},
    wrecks: {},
    ...createSocietyDefaults(config.startEpochMin ?? 0),
    activeEvents: (config.activeEvents ?? []).map((e) => ({ ...e })),
    timers: [],
    nextIdSeq: 0,
    landingCorridorH3: config.landingCorridorH3,
    dirtyCells: [],
    dirtyAgents: [],
    dirtyStructures: [],
    recentHighlights: [],
  };
}

function createSocietyDefaults(startEpochMin: number) {
  return {
    plates: {},
    plateTally: { inscribed: 0, copies: 0, editedCopies: 0, crossNodeCopies: 0 },
    nextWeatherAtEpochMin: startEpochMin + FIRST_FRONT_DELAY_MIN,
    awardedMilestones: {},
    perimeterAlertThrottle: {},
    nodeBeaconCooldownEpochMin: {},
  };
}

export interface AgentUnitInit {
  readonly agentId: AgentId;
  readonly nodeId?: string;
  readonly gridTag?: string;
  readonly serialNumber: string;
  readonly callsign: string;
  readonly sponsorOperatorTag: string;
  readonly modelId: string;
  readonly loadout: LoadoutId;
  readonly h3Index: H3Index;
  readonly orders: MissionOrders;
  readonly catalogue: CatalogueData;
  readonly lifecycleState?: AgentUnit["lifecycleState"];
}

function createInitialChassis(init: AgentUnitInit): ChassisState {
  const loadout = init.catalogue.loadouts[init.loadout];
  return {
    model: "MK-I",
    dryMassKg: loadout.dryMassKg,
    batteryKwh: 12.0,
    batteryMaxKwh: 12.0,
    hullPct: 100,
    cargoCapacityKg: loadout.cargoCapacityKg,
    subsystems: {
      power: 1,
      drive: 1,
      manipulator: 1,
      sensors: 1,
      radio: 1,
      thermal: 1,
    },
  };
}

function resolveNodeId(init: AgentUnitInit): string {
  const derivedNode = init.nodeId
    ? sanitizeNodeId(init.nodeId)
    : sanitizeNodeId(init.sponsorOperatorTag);
  return derivedNode.length > 0 ? derivedNode : `node-${init.agentId}`;
}

function createAgentRuntimeDefaults() {
  return {
    taskQueue: [],
    standingOrders: [],
    nvramLog: "",
    contactsLedger: {},
    rfInboxBuffer: [],
    rfOverflowCount: 0,
    eventOverflowCount: 0,
    tunedChannels: [],
    standbyMode: "none" as const,
    standbyUntilEpochMin: null,
    uplinkLost: false,
    occupyingH3: null,
    jammingUntilEpochMin: null,
    jammingRadiusKm: 0,
    directives: [],
    pendingEvents: [],
    standingOrderFiredAtMin: {},
  };
}

/** Fills fields a sector saved by an earlier build does not carry yet. */
export function withWorldDefaults(saved: WorldState): WorldState {
  const blank = createInitialWorld({ sectorId: saved.sectorId, seed: saved.seed, startEpochMin: saved.clock.epochMin, cells: [], landingCorridorH3: saved.landingCorridorH3 });
  const agents: Record<AgentId, AgentUnit> = {};
  for (const [id, unit] of Object.entries(saved.agents)) {
    agents[id] = { ...createAgentRuntimeDefaults(), ...unit };
  }
  return { ...blank, ...saved, agents };
}

export function createAgentUnit(init: AgentUnitInit): AgentUnit {
  return {
    agentId: init.agentId,
    nodeId: resolveNodeId(init),
    ...(init.gridTag ? { gridTag: init.gridTag } : {}),
    serialNumber: init.serialNumber,
    callsign: init.callsign,
    sponsorOperatorTag: maskSponsorOperatorTag(init.sponsorOperatorTag),
    modelId: init.modelId,
    lifecycleState: init.lifecycleState ?? "ACTIVE",
    loadout: init.loadout,
    auxRetrofits: [null, null],
    orders: init.orders,
    h3Index: init.h3Index,
    chassis: createInitialChassis(init),
    inventory: {},
    ...createAgentRuntimeDefaults(),
  };
}
