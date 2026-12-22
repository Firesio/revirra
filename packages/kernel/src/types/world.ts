import type { Class2ToolInput, StandingOrderRule } from "./commands";
import type {
  DirectiveAckStatus,
  LifecycleState,
  LoadoutId,
  MaterialId,
  MaterialRecord,
  PoiType,
  RetrofitId,
  SubsystemId,
  WeatherEventKind,
} from "./materials";
import type { InscribedPlate, PlateTally } from "./plates";

export type H3Index = string;
export type AgentId = string;
export type StructureId = string;
export type WreckId = string;

export interface HexPoi {
  readonly type: PoiType;
  intactCryoCore?: boolean;
  cryoCoreStrippedAtEpochMin?: number;
  cryoCoreStrippedBy?: AgentId;
  necroticSamples?: number;
  bioSamplesRemaining?: number;
  blackBoxId?: string;
  blackBoxCoordinates?: string;
  blackBoxSummary?: string;
  precisionPartsCache?: number;
  scavenged?: boolean;
}

export interface RevivalMetrics {
  soilHealth: number;
  biomass: number;
  airPurity: number;
}

export interface HexCell {
  readonly h3Index: H3Index;
  readonly lat: number;
  readonly lon: number;
  readonly elevationM: number;
  readonly biome: string;
  readonly isWater: boolean;
  readonly fordableRuin: boolean;
  fordFloodedUntilEpochMin: number;
  readonly neighbors: readonly H3Index[];
  sunlightIndex: number;
  windIndex: number;
  geothermalIndex: number;
  waterAvailability: number;
  urbanRuinDensity: number;
  poi: HexPoi | null;
  resources: MaterialRecord;
  groundItems: MaterialRecord;
  revivalMetrics: RevivalMetrics;
  tailingsLoad: number;
  busBufferKwh: number;
  occupiedByUnitId: AgentId | null;
  isGreenHex: boolean;
  revivedByNodeId?: string;
  discoveredBy: AgentId | null;
  discoveredAtEpochMin: number | null;
}

export interface MissionOrders {
  readonly hardConstraints: readonly string[];
  readonly priorities: readonly string[];
}

export interface ChassisState {
  readonly model: "MK-I";
  dryMassKg: number;
  batteryKwh: number;
  batteryMaxKwh: number;
  hullPct: number;
  cargoCapacityKg: number;
  subsystems: Record<SubsystemId, number>;
}

export interface QueuedTask {
  readonly taskId: string;
  readonly input: Class2ToolInput;
  readonly subsystem: SubsystemId;
  remainingMin: number;
  totalMin: number;
  estimatedKwh: number;
  spentKwh: number;
  startedAtEpochMin: number | null;
  targetStructureId?: StructureId;
  /** Next cell of a drive that is under way; minutes and energy then describe this leg only. */
  legH3?: H3Index;
}

export interface RfPacket {
  readonly packetId: string;
  readonly fromAgentId: AgentId;
  readonly fromCallsign: string;
  readonly scope: "local" | "regional" | "node" | "orbital_beacon";
  readonly channel: string;
  readonly message: string;
  readonly epochMin: number;
  readonly realTimeMs: number;
  readonly bearingDeg: number;
  readonly signalStrength: number;
  readonly addressed: boolean;
  readonly carrierOffline?: boolean;
  readonly jammed?: boolean;
  readonly piggybackOnly?: boolean;
  readonly urgent?: boolean;
  readonly sharedH3?: readonly string[];
}

export interface SponsorDirective {
  readonly directiveId: string;
  readonly sponsorOperatorTag: string;
  readonly text: string;
  readonly sentAtEpochMin: number;
  readonly arrivesAtEpochMin: number;
  delivered: boolean;
  acknowledged?: {
    readonly status: DirectiveAckStatus;
    readonly reason: string;
    readonly epochMin: number;
  };
}

export interface ContactRecord {
  readonly peerAgentId: AgentId;
  peerCallsign: string;
  lastSeenEpochMin: number;
  lastSeenH3: H3Index;
  lastSeenLat: number;
  lastSeenLon: number;
  transfersReceived: MaterialRecord;
  transfersSent: MaterialRecord;
  plumeDamageDealt: number;
  hostileActs: string[];
}

export interface AgentUnit {
  readonly agentId: AgentId;
  nodeId: string;
  gridTag?: string;
  lastBeaconEpochMin?: number;
  lastUrgentNodeMsgMs?: number;
  spawnShieldUntilEpochMin?: number;
  lastSosEpochMin?: number;
  serialNumber: string;
  callsign: string;
  sponsorOperatorTag: string;
  modelId: string;
  lifecycleState: LifecycleState;
  readonly loadout: LoadoutId;
  auxRetrofits: [RetrofitId | null, RetrofitId | null];
  readonly orders: MissionOrders;
  h3Index: H3Index;
  chassis: ChassisState;
  inventory: MaterialRecord;
  taskQueue: QueuedTask[];
  standingOrders: StandingOrderRule[];
  nvramLog: string;
  contactsLedger: Record<AgentId, ContactRecord>;
  rfInboxBuffer: RfPacket[];
  /** Packets and events overwritten since the last read because a buffer was full. */
  rfOverflowCount: number;
  eventOverflowCount: number;
  tunedChannels: string[];
  standbyMode: "none" | "normal" | "sealed";
  standbyUntilEpochMin: number | null;
  uplinkLost: boolean;
  occupyingH3: H3Index | null;
  jammingUntilEpochMin: number | null;
  jammingRadiusKm: number;
  directives: SponsorDirective[];
  pendingEvents: DomainEvent[];
  /** When each firmware rule last fired; cleared once its condition stops holding. */
  standingOrderFiredAtMin: Record<string, number>;
}

export type StructureStatus = "IN_PROGRESS" | "OPERATIONAL" | "FAULTED";

export type StructureTier = 1 | 2 | 3;

export interface EscrowOffer {
  readonly offerId: string;
  readonly structureId: StructureId;
  readonly sellerAgentId: AgentId;
  readonly sellerNodeId: string;
  readonly offerItem: MaterialId;
  readonly offerQty: number;
  readonly requestItem: MaterialId;
  readonly requestQty: number;
  readonly createdAtEpochMin: number;
  readonly targetNodeId?: string;
}

export interface StructureInstance {
  readonly structureId: StructureId;
  readonly template: string;
  readonly params: Record<string, string | number | boolean>;
  readonly ownerAgentId: AgentId;
  ownerNodeId: string;
  tier: StructureTier;
  allowedNodes: string[];
  gridTag?: string;
  readonly h3Index: H3Index;
  integrityPct: number;
  status: StructureStatus;
  readonly buildStagesTotal: number;
  buildStagesDone: number;
  buildProgressMin: number;
  readonly buildTotalMin: number;
  materialCostPaid: MaterialRecord;
  locked: boolean;
  storedKwh: number;
  storageInventory: MaterialRecord;
  settings: Record<string, string | number | boolean>;
  activeBurnFuel: MaterialId | "biomass" | null;
  seedBedSeeded: boolean;
  offshootProgressHours: number;
  escrowOffers?: EscrowOffer[];
}

export interface Wreck {
  readonly wreckId: WreckId;
  readonly formerSerial: string;
  readonly formerCallsign: string;
  readonly formerAgentId: AgentId;
  readonly h3Index: H3Index;
  readonly createdAtEpochMin: number;
  recoverableScrapSteel: number;
  inventory: MaterialRecord;
  auxRetrofits: RetrofitId[];
}

export interface ActiveWorldEvent {
  readonly eventId: string;
  readonly kind: WeatherEventKind;
  readonly startedAtEpochMin: number;
  readonly endsAtEpochMin: number;
  readonly precursorAtEpochMin: number;
  precursorEmitted: boolean;
  activeEmitted: boolean;
  endedEmitted: boolean;
  /** Units whose own instruments already reported this front. */
  warnedUnitIds: AgentId[];
  readonly targetH3?: H3Index;
}

export type TimerKind = "DISCONNECT_GRACE" | "FOUNDRY_REBUILD";

export interface ScheduledTimer {
  readonly timerId: string;
  readonly kind: TimerKind;
  readonly dueRealMs: number;
  readonly agentId: AgentId;
}

export interface WorldClock {
  epochMin: number;
  realTimeMs: number;
  subtickCount: number;
  windDirectionDeg: number;
  windSpeedMs: number;
  solarAngleDeg: number;
}

export type HighlightCategory =
  | "ecological_dilemma"
  | "biosphere_milestone"
  | "chassis_loss"
  | "conflict"
  | "world_event"
  | "infrastructure"
  | "cooperation"
  | "defiance";

export interface ScoredHighlight {
  readonly eventId: string;
  readonly epochMin: number;
  readonly score: number;
  readonly category: HighlightCategory;
  readonly summary: string;
  readonly h3Index?: H3Index;
  readonly agentIds: readonly AgentId[];
}

export interface DomainEvent {
  readonly eventId: string;
  readonly type: string;
  readonly epochMin: number;
  readonly h3Index?: H3Index;
  readonly agentId?: AgentId;
  readonly targetAgentId?: AgentId;
  /** Delivers the event to every chassis of this node. */
  readonly targetNodeId?: string;
  /** Delivers the event to every chassis in the sector. */
  readonly broadcast?: boolean;
  readonly structureId?: StructureId;
  readonly summary: string;
  readonly data?: Readonly<Record<string, string | number | boolean | readonly string[]>>;
}

export interface WorldState {
  readonly sectorId: string;
  readonly seed: number;
  rngState: number;
  clock: WorldClock;
  cells: Record<H3Index, HexCell>;
  agents: Record<AgentId, AgentUnit>;
  structures: Record<StructureId, StructureInstance>;
  wrecks: Record<WreckId, Wreck>;
  plates: Record<string, InscribedPlate>;
  plateTally: PlateTally;
  /** When the next seeded weather front is drawn. */
  nextWeatherAtEpochMin: number;
  activeEvents: ActiveWorldEvent[];
  timers: ScheduledTimer[];
  nextIdSeq: number;
  landingCorridorH3: H3Index;
  dirtyCells: H3Index[];
  dirtyAgents: AgentId[];
  dirtyStructures: StructureId[];
  recentHighlights: ScoredHighlight[];
  awardedMilestones?: Record<string, string[]>;
  perimeterAlertThrottle?: Record<string, number>;
  nodeBeaconCooldownEpochMin?: Record<string, number>;
}
