import type { Class2ToolInput, StandingOrderRule } from "./commands";
import type {
  DirectiveAckStatus,
  LifecycleState,
  LoadoutId,
  MaterialRecord,
  PoiType,
  RetrofitId,
  SeedId,
  SubsystemId,
} from "./materials";
import type { InscribedPlate, PlateTally } from "./plates";
import type { StructureInstance } from "./structures";
import type { AcidFog, ActiveWorldEvent, GeoArea } from "./weather";

export type H3Index = string;
export type AgentId = string;
export type StructureId = string;
export type WreckId = string;

export interface RecordedPlace {
  readonly h3Index: H3Index;
  readonly lat: number;
  readonly lon: number;
  readonly kind: PoiType;
}

export interface HexPoi {
  readonly type: PoiType;
  intactCryoCore?: boolean;
  cryoCoreStrippedAtEpochMin?: number;
  cryoCoreStrippedBy?: AgentId;
  necroticSamples?: number;
  bioSamplesRemaining?: number;
  /** The one kind of seed this vault keeps. */
  readonly seedKind?: SeedId;
  blackBoxId?: string;
  /** The last waypoint in the recorder; `null` when its route log cannot be read. */
  recordedPlace?: RecordedPlace | null;
  blackBoxSummary?: string;
  precisionPartsCache?: number;
  scavenged?: boolean;
}

export interface RevivalMetrics {
  soilHealth: number;
  biomass: number;
  airPurity: number;
}

/** What the fields of filter towers do to the air over a cell. */
export interface CellFilter {
  /** Acid taken out along each kilometre: fields over one cell add up. */
  readonly perKm: number;
  /** How full the field is, 0..1. */
  readonly strength: number;
  /** The tower whose field is the strongest here. */
  readonly structureId: StructureId;
}

export interface HexCell {
  readonly h3Index: H3Index;
  readonly lat: number;
  readonly lon: number;
  readonly elevationM: number;
  /** Metres it stands over the land around; below 0 in a hollow. */
  readonly reliefM: number;
  readonly biome: string;
  readonly isWater: boolean;
  readonly fordableRuin: boolean;
  readonly neighbors: readonly H3Index[];
  /** Coarse H3 cell (Res 3, about 120 km across) this ground belongs to; weather is drawn per region. */
  readonly regionH3: H3Index;
  /** Air purity this ground settles back to when nobody tends or poisons it. */
  readonly ambientAir: number;
  sunlightIndex: number;
  windIndex: number;
  geothermalIndex: number;
  waterAvailability: number;
  urbanRuinDensity: number;
  poi: HexPoi | null;
  resources: MaterialRecord;
  /** What was taken out of each deposit so far: the more is gone, the deeper lies the rest. */
  dug?: MaterialRecord;
  groundItems: MaterialRecord;
  revivalMetrics: RevivalMetrics;
  tailingsLoad: number;
  busBufferKwh: number;
  /** What the structures on its bus drew in the last cycle; read off, never stored. */
  busTakesKw?: number;
  /** Current nothing on its bus could take in the last cycle; read off, never stored. */
  busSpillsKw?: number;
  /** Laid anew in every cycle; read off, never stored. */
  filter?: CellFilter;
  occupiedByUnitId: AgentId | null;
  isGreenHex: boolean;
  revivedByNodeId?: string;
  /** Which kinds of seed the living cover came from. */
  flora?: readonly SeedId[];
  /** What was done here and by whom, oldest first. Traces fade like everything else. */
  traces?: readonly GroundTrace[];
}

export interface GroundTrace {
  readonly byAgentId: AgentId;
  readonly byCallsign: string;
  readonly byNodeId: string;
  readonly act: string;
  readonly epochMin: number;
}

/** Something said over the radio about one place, as the charts of its hearers keep it. */
export interface PlaceMark {
  readonly markId: string;
  readonly h3Index: H3Index;
  readonly byAgentId: AgentId;
  readonly byCallsign: string;
  readonly byNodeId: string;
  readonly text: string;
  readonly epochMin: number;
  /** Said to the own node only. */
  readonly isInternal: boolean;
  /** Nodes that heard it. */
  nodeIds: string[];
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
  /** A recharge under way: what it has brought so far, and when current last came. */
  chargedKwh?: number;
  /** The part of it that came out of electrolyte aboard. */
  carriedKwh?: number;
  /** A dig under way: what it set out to load once it saw the deposit and the rack. */
  workKg?: number;
  lastChargeEpochMin?: number;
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
  readonly viaRelay?: string;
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
  /** What this peer did to the chassis or to what its node built, good or bad, as far as it was seen. */
  deeds?: string[];
}

export interface LiftTransit {
  readonly fromH3: H3Index;
  readonly toH3: H3Index;
  readonly launchedAtEpochMin: number;
  readonly landsAtEpochMin: number;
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
  /** Set while a lift pod carries the chassis; `h3Index` stays at the launch site until touchdown. */
  transit?: LiftTransit;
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
  /** Set while acid fog stands over the chassis. */
  fogSinceEpochMin?: number;
  /** Acid clinging to the hull, 0 to 1; it goes on eating until it is washed off. */
  acidFilm?: number;
  /** The shelter whose place this chassis holds. */
  shelteredIn?: StructureId;
  directives: SponsorDirective[];
  pendingEvents: DomainEvent[];
  /** When each firmware rule last fired; cleared once its condition stops holding. */
  standingOrderFiredAtMin: Record<string, number>;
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
  /** Set for weather, which covers more than one cell. */
  readonly area?: GeoArea;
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
  /** Delivers the event to every chassis inside this circle. */
  readonly area?: GeoArea;
  readonly structureId?: StructureId;
  readonly summary: string;
  readonly data?: Readonly<Record<string, string | number | boolean | readonly string[]>>;
}

export interface WorldState {
  readonly seed: number;
  rngState: number;
  clock: WorldClock;
  /** Ground close enough to somebody to matter. Everything else is untouched baseline and is not loaded. */
  cells: Record<H3Index, HexCell>;
  agents: Record<AgentId, AgentUnit>;
  structures: Record<StructureId, StructureInstance>;
  wrecks: Record<WreckId, Wreck>;
  plates: Record<string, InscribedPlate>;
  /** What was said about places, by mark id. */
  marks: Record<string, PlaceMark>;
  plateTally: PlateTally;
  /** When the next seeded weather front is drawn, for each region somebody works in. */
  nextFrontAtByRegion: Record<H3Index, number>;
  nextSupplyNoticeAtEpochMin: number;
  /** The announced EQA supply pod, until it is down. */
  supplyDrop?: { readonly h3Index: H3Index; readonly landsAtEpochMin: number };
  activeEvents: ActiveWorldEvent[];
  acidFogs: AcidFog[];
  /** When the next bank of acid fog rises near worked ground, for each region. */
  nextFogAtByRegion: Record<H3Index, number>;
  /** When each lift pod a node has sent out is ready to fly again. */
  podsReturningByNode: Record<string, number[]>;
  timers: ScheduledTimer[];
  nextIdSeq: number;
  dirtyCells: H3Index[];
  dirtyAgents: AgentId[];
  dirtyStructures: StructureId[];
  recentHighlights: ScoredHighlight[];
  /** What each node has been credited for, and when. */
  awardedMilestones?: Record<string, { id: string; epochMin: number }[]>;
  perimeterAlertThrottle?: Record<string, number>;
  nodeBeaconCooldownEpochMin?: Record<string, number>;
}
