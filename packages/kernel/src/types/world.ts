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
  groundItems: MaterialRecord;
  revivalMetrics: RevivalMetrics;
  tailingsLoad: number;
  busBufferKwh: number;
  occupiedByUnitId: AgentId | null;
  isGreenHex: boolean;
  revivedByNodeId?: string;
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
  /** A payment kept for the seller of a settled offer: nobody can accept it, only the seller's node collects it. */
  readonly isPayment?: true;
}

export interface StructureInstance {
  readonly structureId: StructureId;
  readonly template: string;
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
  /** Fuel feed of a burner in percent; full when absent. */
  throttlePct?: number;
  /** What a producer delivered in the last step. */
  outputKw?: number;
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

/** A circle on the globe. */
export interface GeoArea {
  readonly lat: number;
  readonly lon: number;
  readonly radiusKm: number;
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
  /** Ground under the front; nothing outside it feels the weather. */
  readonly area: GeoArea;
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
  plateTally: PlateTally;
  /** When the next seeded weather front is drawn, for each region somebody works in. */
  nextFrontAtByRegion: Record<H3Index, number>;
  nextSupplyNoticeAtEpochMin: number;
  /** The announced EQA supply pod, until it is down. */
  supplyDrop?: { readonly h3Index: H3Index; readonly landsAtEpochMin: number };
  activeEvents: ActiveWorldEvent[];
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
