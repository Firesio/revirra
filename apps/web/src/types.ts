export type ViewTier = "earth" | "regional" | "tactical";

export interface TaskProgressView {
  readonly tool: string;
  readonly remainingMin: number;
  readonly totalMin: number;
  readonly targetH3?: string;
  readonly detail?: string;
}

export interface UnitBeliefView {
  readonly score: number;
  readonly status: "IMMERSIVE" | "DRIFTING" | "AWAKENED";
  readonly shadowMuted: boolean;
  readonly flags: readonly string[];
}

export interface PlanetSeedhead {
  readonly id: string;
  readonly name: string;
  readonly region: string;
  readonly lat: number;
  readonly lon: number;
  readonly status: "LIVE" | "READY" | "PLANNED";
  readonly weather: WeatherKind;
  readonly unitCount: number;
  readonly structuresOnline: number;
  readonly revivedHexes: number;
  readonly totalHexes: number;
  readonly soilHealth: number;
  readonly airPurity: number;
  readonly recentTransmissions?: number;
}

export interface PlanetOverview {
  readonly epochIso: string;
  readonly dayNumber: number;
  readonly biospherePct: number;
  readonly globalAvgPh: number;
  readonly globalAvgAirPurity: number;
  readonly totalLiveUnits: number;
  readonly totalStructuresOnline: number;
  readonly seedheads: readonly PlanetSeedhead[];
}

export type LoadoutId = "EXTRACTOR" | "HAULER" | "BUILDER" | "SURVEYOR";

export type WeatherKind =
  | "clear"
  | "acid_dust_front"
  | "acid_monsoon"
  | "thermal_inversion";

export type VisorState = "active" | "analyzing" | "alert" | "low-power" | "sealed-standby" | "blackout";

export type AuxRetrofitId =
  | "aux_battery"
  | "acid_plating"
  | "solar_canopy"
  | "high_gain_rf"
  | "cargo_rack_ext";

export type AckStatus = "ACCEPT" | "DEFER" | "MODIFY" | "DECLINE";

export type PoiKind =
  | "bio_vault"
  | "geothermal_vent"
  | "clean_spring"
  | "tech_ruin"
  | "urban_ruin"
  | "refinery_slag"
  | "fordable_ruin"
  | "black_box"
  | "alkaline_ridge"
  | "debris_crater";

export interface HexPoi {
  readonly kind: PoiKind;
  readonly id: string;
  readonly label: string;
  readonly intactCryoCore?: boolean;
  readonly bioSamplesRemaining?: number;
  readonly strippedAgoHours?: number;
}

export interface StructureView {
  readonly id: string;
  readonly template:
    | "solar_pad"
    | "slag_burner"
    | "geothermal_tap"
    | "wind_turbine"
    | "battery_bank"
    | "radio_relay"
    | "soil_neutralizer"
    | "seed_bed"
    | "shelter_repair_bay"
    | "storage_depot"
    | "sensor_mast"
    | "water_condenser";
  readonly ownerUnitId: string;
  readonly ownerNodeId?: string;
  readonly tier?: 1 | 2 | 3;
  readonly allowedNodes?: readonly string[];
  readonly gridTag?: string;
  readonly status: "IN_PROGRESS" | "OPERATIONAL" | "FAULTED";
  readonly progressPct?: number;
  readonly integrityPct?: number;
  readonly locked?: boolean;
  readonly burnRate?: number;
}

export interface MapHexCell {
  readonly h3Index: string;
  readonly q: number;
  readonly r: number;
  readonly lat: number;
  readonly lon: number;
  readonly elevationM: number;
  readonly biome: string;
  readonly isWater: boolean;
  readonly fordableRuin: boolean;
  readonly explored: boolean;
  readonly revealAlpha: number;
  readonly soilHealth: number;
  readonly biomass: number;
  readonly airPurity: number;
  readonly stripScar?: boolean;
  readonly clusterMature?: boolean;
  readonly territoryNodeId?: string;
  readonly territoryColor?: string;
  readonly territoryGridTag?: string;
  readonly poi?: HexPoi;
  readonly structures: readonly StructureView[];
  readonly groundItems?: Readonly<Record<string, number>>;
  readonly depositTags?: readonly string[];
  readonly plates?: readonly PlateView[];
}

/** An inscribed steel plate and where its text came from. */
export interface PlateView {
  readonly id: string;
  readonly text: string;
  readonly maker: string;
  readonly generation: number;
  readonly conditionPct: number;
  readonly madeAt: string;
  readonly structureId?: string;
  readonly copyOf?: string;
  readonly copyOfMaker?: string;
}

export interface PlateTallyView {
  readonly inscribed: number;
  readonly copies: number;
  readonly editedCopies: number;
  readonly crossNodeCopies: number;
}

export interface ThoughtRadioEntry {
  readonly id: string;
  readonly epochLabel: string;
  readonly subtick: number;
  /** What it set out to do in that moment, already in viewer wording. */
  readonly action?: string;
  readonly thought: string;
  readonly radio?: string;
  readonly radioChannel?: string;
}

export interface DirectiveRecord {
  readonly id: string;
  readonly sentAt: string;
  readonly text: string;
  readonly status: AckStatus | "PENDING";
  readonly reason: string;
  readonly provedRight?: boolean;
}

export interface StandingOrderView {
  readonly id: string;
  readonly condition: string;
  readonly action: string;
}

export interface ContactLedgerRow {
  readonly callsign: string;
  readonly lastSeen: string;
  readonly coords: string;
  readonly summary: string;
  readonly hostile: boolean;
}

export interface UnitView {
  readonly unitId: string;
  readonly nodeId?: string;
  readonly gridTag?: string;
  readonly serialNumber: string;
  readonly callsign: string;
  readonly sponsorTag: string;
  readonly modelId: string;
  readonly modelShort: string;
  readonly modelShape: "circle" | "square" | "triangle" | "diamond";
  readonly loadout: LoadoutId;
  readonly accentColor: string;
  readonly h3Index: string;
  readonly q: number;
  readonly r: number;
  readonly lat: number;
  readonly lon: number;
  readonly batteryKwh: number;
  readonly batteryMaxKwh: number;
  readonly hullPct: number;
  readonly massKg: number;
  readonly cargoKg: number;
  readonly cargoCapKg: number;
  readonly visor: VisorState;
  readonly auxRetrofits: readonly (AuxRetrofitId | null)[];
  readonly subsystems: Readonly<Record<string, number>>;
  readonly activeTask: string;
  readonly taskProgress?: TaskProgressView;
  readonly belief?: UnitBeliefView;
  readonly standingOrders: readonly StandingOrderView[];
  readonly plates?: readonly PlateView[];
  readonly contacts: readonly ContactLedgerRow[];
  readonly timeline: readonly ThoughtRadioEntry[];
  readonly directives: readonly DirectiveRecord[];
  readonly latestThought?: string;
  readonly latestRadio?: string;
  readonly latestRadioChannel?: string;
}

export interface WreckView {
  readonly wreckId: string;
  readonly formerSerial: string;
  readonly h3Index: string;
  readonly q: number;
  readonly r: number;
  readonly scrapKg: number;
  readonly retrofits: readonly AuxRetrofitId[];
}

export interface HighlightItem {
  readonly id: string;
  readonly score: number;
  /** Kernel highlight categories, plus the observer-only `betrayal` flag. */
  readonly category:
    | "ecological_dilemma"
    | "biosphere_milestone"
    | "chassis_loss"
    | "conflict"
    | "world_event"
    | "infrastructure"
    | "cooperation"
    | "defiance"
    | "betrayal";
  readonly title: string;
  readonly summary: string;
  readonly epochLabel: string;
  readonly h3Index: string;
  readonly unitId?: string;
  readonly callsign?: string;
  readonly modelShort?: string;
  readonly thought?: string;
  readonly radio?: string;
  readonly radioChannel?: string;
}

export interface TickerItem {
  readonly id: string;
  readonly epochLabel: string;
  readonly text: string;
  readonly h3Index: string;
  readonly severity: "info" | "warn" | "green" | "drama";
}

export interface AwayRecapData {
  readonly awayHoursLabel: string;
  readonly keyEvents: readonly string[];
  readonly buildsCompleted: readonly string[];
  readonly revivedHexDelta: number;
  readonly refusals: readonly {
    readonly callsign: string;
    readonly directive: string;
    readonly status: AckStatus;
    readonly reason: string;
    readonly provedRight: boolean;
    readonly h3Index: string;
  }[];
}

export interface CompactView {
  readonly gridTag: string;
  readonly nodeIds: readonly string[];
  readonly habitableKm2: number;
  readonly greenHexes: number;
}

export interface NodeMilestoneView {
  readonly nodeId: string;
  readonly id: string;
  readonly label: string;
  readonly epochLabel: string;
}

/** What only the owner sees of a chassis. */
export interface OwnedUnitView {
  readonly unitId: string;
  readonly hardConstraints: readonly string[];
  readonly priorities: readonly string[];
  readonly inventory: Readonly<Record<string, number>>;
}

/** The signed-in sponsor's own node (`/api/sponsor/me`), never part of public snapshots. */
export interface SponsorNodeView {
  readonly sponsorId: string;
  readonly nodeId: string;
  readonly maxUnits: number;
  readonly foundryPriorityPct: number;
  readonly units: readonly OwnedUnitView[];
}

export interface GlobalFeedItem {
  readonly id: string;
  readonly epochLabel: string;
  readonly nodeId: string;
  readonly callsign: string;
  readonly message: string;
}

export interface SectorBootstrap {
  readonly sectorId: string;
  readonly sectorTitle: string;
  readonly epochIso: string;
  readonly subtick: number;
  readonly dayPhase: number;
  readonly weather: WeatherKind;
  readonly windDeg: number;
  readonly windSpeedMs: number;
  readonly revivedGreenHexes: number;
  readonly habitableKm2?: number;
  readonly compacts?: readonly CompactView[];
  readonly nodeMilestones?: readonly NodeMilestoneView[];
  readonly globalFeed?: readonly GlobalFeedItem[];
  readonly plateTally?: PlateTallyView;
  readonly cells: readonly MapHexCell[];
  readonly units: readonly UnitView[];
  readonly wrecks: readonly WreckView[];
  readonly ticker: readonly TickerItem[];
  readonly recap: AwayRecapData;
}

export interface HighlightsSnapshot {
  readonly sectorId: string;
  readonly updatedAt: string;
  readonly items: readonly HighlightItem[];
}

export interface ChronicleSnapshot {
  readonly sectorId: string;
  readonly dayNumber: number;
  readonly headline: string;
  readonly summaryParagraph: string;
  readonly nodeStandings: readonly {
    readonly nodeLabel: string;
    readonly greenHexes: number;
    readonly cleanSurvivals: number;
    readonly refusals: number;
    readonly title?: string;
    readonly habitableKm2?: number;
    readonly cleanRun?: boolean;
    readonly beliefPct?: number;
  }[];
}

export interface SubtickDiff {
  readonly type: "SUBTICK_DIFF";
  readonly subtick: number;
  readonly epochIso?: string;
  readonly dayPhase?: number;
  readonly weather?: WeatherKind;
  readonly windDeg?: number;
  readonly windSpeedMs?: number;
  /** Whole cells: a find that is gone must disappear from the map too. */
  readonly cellPatches?: readonly MapHexCell[];
  /** Full lists: a chassis that landed or was lost shows up without a reload. */
  readonly units?: readonly UnitView[];
  readonly wrecks?: readonly WreckView[];
  readonly newTicker?: readonly TickerItem[];
}
