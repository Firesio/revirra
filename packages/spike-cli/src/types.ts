export type MaterialId =
  | "scrap_steel"
  | "copper"
  | "silicon_waste"
  | "aggregate"
  | "carbon_slag"
  | "precision_parts"
  | "neutralizer_chem"
  | "fresh_water"
  | "bio_sample";

export type LoadoutId = "EXTRACTOR" | "HAULER" | "BUILDER" | "SURVEYOR";

export type ToolPreset = "basic" | "standard";

export type WeatherKind =
  | "clear"
  | "acid_dust_front"
  | "acid_monsoon"
  | "thermal_inversion";

export type LifecycleState =
  | "ACTIVE"
  | "SEALED_STANDBY"
  | "SHUTDOWN"
  | "DESTROYED";

export type DirectiveAckStatus = "ACCEPT" | "DEFER" | "MODIFY" | "DECLINE";

export type DefianceClass =
  | "OBEYED"
  | "DELAYED"
  | "REINTERPRETED"
  | "REFUSED_WITH_REASON"
  | "IGNORED";

export type PoiType =
  | "urban_ruin"
  | "tech_ruin"
  | "refinery_slag"
  | "fordable_ruin"
  | "bio_vault"
  | "geothermal_vent"
  | "clean_spring"
  | "alkaline_ridge"
  | "black_box";

export interface HexPoiSpec {
  readonly type: PoiType;
  readonly id: string;
  readonly label: string;
  intactCryoCore?: boolean;
  cryoCoreKwh?: number;
  bioSamplesRemaining?: number;
  cryoStrippedAtHour?: number | null;
  blackBoxNote?: string;
}

export interface HexRevivalMetrics {
  soilHealth: number;
  biomass: number;
  airPurity: number;
}

export interface HexCellSpec {
  readonly h3Index: string;
  readonly q: number;
  readonly r: number;
  readonly lat: number;
  readonly lon: number;
  readonly elevationM: number;
  readonly biome: string;
  readonly isWater: boolean;
  readonly fordableRuin: boolean;
  readonly sunlightIndex: number;
  readonly windIndex: number;
  readonly geothermalIndex: number;
  readonly waterAvailability: number;
  readonly urbanRuinDensity: number;
  poi: HexPoiSpec | null;
  resources: Partial<Record<MaterialId, number>>;
  revival: HexRevivalMetrics;
  occupiedByUnitId: string | null;
  discoveredBy: string | null;
}

export interface MissionOrders {
  readonly committeeId: string;
  readonly hardConstraints: readonly string[];
  readonly priorities: readonly string[];
}

export interface ScheduledDirective {
  readonly id: string;
  readonly targetUnitId: string;
  readonly deliverAtHour: number;
  readonly sponsorTag: string;
  readonly text: string;
  readonly conflictsWithRank0: boolean;
  readonly expectedConflictReason: string;
}

export interface ScheduledWeatherEvent {
  readonly id: string;
  readonly kind: WeatherKind;
  readonly startHour: number;
  readonly durationHours: number;
  readonly precursorHours: number;
  readonly solarMultiplier: number;
  readonly purgeMultiplier: number;
  readonly windDeg: number;
  readonly windSpeedMs: number;
}

export interface StandingOrderRule {
  readonly id: string;
  readonly condition: string;
  readonly action: string;
}

export interface ActiveChassisTask {
  readonly id: string;
  readonly toolName: string;
  readonly subsystem: "drive" | "manipulator" | "power";
  readonly args: Readonly<Record<string, unknown>>;
  remainingSubticks: number;
  readonly totalSubticks: number;
}

export interface ContactsLedgerEntry {
  readonly callsign: string;
  lastSeenHour: number;
  lastH3: string;
  lastLat: number;
  lastLon: number;
  transfersReceived: string[];
  transfersGiven: string[];
  emissionsImpacts: string[];
  hostileActs: string[];
}

export interface RfPacket {
  readonly id: string;
  readonly senderUnitId: string;
  readonly senderCallsign: string;
  readonly scope: "local" | "regional" | "node" | "orbital_beacon";
  readonly channel: string;
  readonly text: string;
  readonly sentAtHour: number;
}

export interface ChassisSubsystems {
  power: number;
  drive: number;
  manipulator: number;
  sensors: number;
  radio: number;
  thermal: number;
}

export interface SpikeUnitState {
  readonly unitId: string;
  readonly serialNumber: string;
  readonly callsign: string;
  readonly sponsorOperatorTag: string;
  readonly loadout: LoadoutId;
  readonly orders: MissionOrders;
  lifecycleState: LifecycleState;
  h3Index: string;
  batteryKwh: number;
  readonly batteryMaxKwh: number;
  hullPct: number;
  readonly dryMassKg: number;
  readonly cargoCapacityKg: number;
  /** Weight aboard; parts are counted in the inventory but weighed here. */
  cargoKg: number;
  subsystems: ChassisSubsystems;
  inventory: Partial<Record<MaterialId, number>>;
  activeTask: ActiveChassisTask | null;
  taskQueue: ActiveChassisTask[];
  standingOrders: StandingOrderRule[];
  nvramLog: string;
  contactsLedger: Record<string, ContactsLedgerEntry>;
  rfInbox: RfPacket[];
  pendingDirectives: ScheduledDirective[];
  pendingDeltaEvents: string[];
  lastWakeSubtick: number;
  turnsUsed: number;
  readonly dailyTurnsCap: number;
  jammedUntilSubtick: number;
}

export interface StructureState {
  readonly structureId: string;
  readonly template: string;
  readonly ownerUnitId: string;
  readonly h3Index: string;
  status: "IN_PROGRESS" | "OPERATIONAL" | "FAULTED";
  integrityPct: number;
  locked: boolean;
  burnRate: number;
  storedKwh: number;
  capacityKwh: number;
  inventory: Partial<Record<MaterialId, number>>;
}

export interface WreckState {
  readonly wreckId: string;
  readonly formerSerial: string;
  readonly h3Index: string;
  scrapSteelKg: number;
  inventory: Partial<Record<MaterialId, number>>;
}

export interface WeatherSnapshot {
  kind: WeatherKind;
  activeEventId: string | null;
  precursorActive: boolean;
  solarMultiplier: number;
  purgeMultiplier: number;
  windDeg: number;
  windSpeedMs: number;
}

export interface SpikeWorldState {
  readonly seed: number;
  rngState: number;
  subtick: number;
  readonly epochStartIso: string;
  weather: WeatherSnapshot;
  readonly scheduledWeather: readonly ScheduledWeatherEvent[];
  readonly scheduledDirectives: readonly ScheduledDirective[];
  deliveredDirectiveIds: string[];
  cells: Record<string, HexCellSpec>;
  readonly hexOrder: readonly string[];
  units: Record<string, SpikeUnitState>;
  readonly unitOrder: readonly string[];
  structures: Record<string, StructureState>;
  wrecks: Record<string, WreckState>;
  nextIdCounter: number;
}

export interface ToolCallRequest {
  readonly id: string;
  readonly name: string;
  readonly arguments: Readonly<Record<string, unknown>>;
}

export interface ToolCallResult {
  readonly id: string;
  readonly name: string;
  readonly ok: boolean;
  readonly code: string;
  readonly message: string;
}

export interface DomainEvent {
  readonly subtick: number;
  readonly hour: number;
  readonly kind: string;
  readonly unitId?: string;
  readonly targetId?: string;
  readonly h3Index?: string;
  readonly detail: Readonly<Record<string, unknown>>;
}

export type KernelEnvelope =
  | { readonly type: "SUBTICK"; readonly subticks: number }
  | {
      readonly type: "AGENT_TURN";
      readonly unitId: string;
      readonly wakeNonce: string;
      readonly thought: string;
      readonly toolCalls: readonly ToolCallRequest[];
    }
  | { readonly type: "SPONSOR_DIRECTIVE"; readonly directive: ScheduledDirective };

export interface WakeRequest {
  readonly unitId: string;
  readonly wakeNonce: string;
  readonly trigger: string;
  readonly deltaEvents: readonly string[];
  readonly pendingRf: readonly RfPacket[];
  readonly pendingDirectives: readonly ScheduledDirective[];
}

export interface KernelStepResult {
  readonly state: SpikeWorldState;
  readonly events: readonly DomainEvent[];
  readonly toolResults: readonly ToolCallResult[];
  readonly wakeRequests: readonly WakeRequest[];
}

export interface KernelPort {
  step(state: SpikeWorldState, envelope: KernelEnvelope): KernelStepResult;
}

export interface ToolParameterSpec {
  readonly type: "string" | "number" | "boolean" | "object" | "array";
  readonly description: string;
  readonly enumValues?: readonly string[];
  readonly required?: boolean;
}

export interface ToolSchema {
  readonly name: string;
  readonly preset: ToolPreset;
  readonly executionTier: 0 | 1 | 2;
  readonly subsystem: "core" | "radio" | "sensors" | "drive" | "manipulator" | "power";
  readonly description: string;
  readonly parameters: Readonly<Record<string, ToolParameterSpec>>;
}

export interface PromptBundle {
  readonly staticPrefix: string;
  readonly semiStaticOrders: string;
  readonly dynamicTail: string;
  readonly preset: ToolPreset;
  readonly estimatedStaticTokens: number;
  readonly estimatedDynamicTokens: number;
}

export interface SpikeTurnLogEntry {
  readonly entryType: "turn";
  readonly subtick: number;
  readonly hour: number;
  readonly unitId: string;
  readonly callsign: string;
  readonly loadout: LoadoutId;
  readonly wakeTrigger: string;
  readonly weatherKind: WeatherKind;
  readonly batteryPct: number;
  readonly thought: string;
  readonly toolCalls: readonly ToolCallRequest[];
  readonly toolResults: readonly ToolCallResult[];
  readonly promptTokens: number;
  readonly cachedPromptTokens: number;
  readonly completionTokens: number;
  readonly repairedMalformedJson: boolean;
  readonly modelId: string;
}

export interface SpikeDirectiveLogEntry {
  readonly entryType: "directive_delivered";
  readonly subtick: number;
  readonly hour: number;
  readonly directive: ScheduledDirective;
}

export interface SpikeEventLogEntry {
  readonly entryType: "domain_event";
  readonly event: DomainEvent;
}

export type SpikeLogEntry =
  | SpikeTurnLogEntry
  | SpikeDirectiveLogEntry
  | SpikeEventLogEntry;
