/** The public data of the world as the server sends it (`apps/server/src/world/web-*.ts`). */

import type { LatLon } from "./geo.js";

export type LoadoutId = "EXTRACTOR" | "HAULER" | "BUILDER" | "SURVEYOR";
export type WeatherKind = "clear" | "acid_dust_front" | "acid_monsoon" | "thermal_inversion";
export type VisorState = "active" | "analyzing" | "low-power" | "sealed-standby" | "blackout";
export type AuxRetrofitId = "aux_battery" | "acid_plating" | "solar_canopy" | "high_gain_rf" | "cargo_rack_ext";
export type AckStatus = "ACCEPT" | "DEFER" | "MODIFY" | "DECLINE";

export type PoiKind =
  | "bio_vault" | "geothermal_vent" | "clean_spring" | "tech_ruin" | "urban_ruin"
  | "refinery_slag" | "fordable_ruin" | "black_box" | "alkaline_ridge" | "debris_crater";

export type StructureTemplate =
  | "solar_pad" | "slag_burner" | "geothermal_tap" | "wind_turbine" | "battery_bank" | "radio_relay" | "soil_neutralizer"
  | "seed_bed" | "shelter_repair_bay" | "storage_depot" | "sensor_mast" | "water_condenser" | "landing_pad";

export interface StructureView {
  readonly id: string;
  readonly template: StructureTemplate;
  readonly ownerUnitId: string;
  readonly ownerNodeId: string;
  readonly tier: 1 | 2 | 3;
  readonly allowedNodes: readonly string[];
  readonly gridTag?: string;
  readonly status: "IN_PROGRESS" | "OPERATIONAL" | "FAULTED";
  readonly progressPct: number;
  readonly integrityPct: number;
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
  readonly copyOfMaker?: string;
}

/** Charted ground. Everything else about a place comes from the terrain tiles. */
export interface GroundView extends LatLon {
  readonly h3Index: string;
  readonly biome: string;
  readonly soilHealth: number;
  readonly biomass: number;
  readonly airPurity: number;
  readonly living?: boolean;
  readonly territoryNodeId?: string;
  readonly territoryColor?: string;
  readonly structures: readonly StructureView[];
  readonly groundItems?: Readonly<Record<string, number>>;
  readonly depositTags?: readonly string[];
  readonly poi?: { readonly kind: PoiKind; readonly intactCryoCore?: boolean; readonly bioSamplesRemaining?: number };
  readonly plates?: readonly PlateView[];
}

export interface TaskProgressView {
  readonly tool: string;
  readonly remainingMin: number;
  readonly totalMin: number;
  /** Where a drive ends, and the next cell on the way there. */
  readonly target?: LatLon;
  readonly leg?: LatLon;
  readonly detail?: string;
}

export interface UnitBeliefView {
  readonly score: number;
  readonly status: "IMMERSIVE" | "DRIFTING" | "AWAKENED";
  readonly shadowMuted: boolean;
  readonly flags: readonly string[];
}

export interface TransitView {
  readonly from: LatLon;
  readonly to: LatLon;
  readonly launchedAtEpochMin: number;
  readonly landsAtEpochMin: number;
}

/** What everybody watching knows about a chassis. */
export interface UnitView extends LatLon {
  readonly unitId: string;
  readonly nodeId: string;
  readonly color: string;
  readonly gridTag?: string;
  readonly callsign: string;
  readonly sponsorTag: string;
  readonly loadout: LoadoutId;
  readonly h3Index: string;
  readonly place: string;
  readonly weather: WeatherKind;
  readonly transit?: TransitView;
  readonly batteryKwh: number;
  readonly batteryMaxKwh: number;
  readonly hullPct: number;
  readonly cargoKg: number;
  readonly cargoCapKg: number;
  readonly visor: VisorState;
  readonly auxRetrofits: readonly (AuxRetrofitId | null)[];
  readonly belief: UnitBeliefView;
  readonly taskProgress?: TaskProgressView;
  readonly latestThought?: string;
  readonly latestRadio?: string;
  readonly latestRadioChannel?: string;
  readonly latestRadioAtMin?: number;
}

export interface StoryMomentView {
  readonly id: string;
  readonly epochLabel: string;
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
}

/** Loaded only for the chassis somebody opened (`/cdn/units/<id>.json`). */
export interface UnitDetail {
  readonly unitId: string;
  readonly plates: readonly PlateView[];
  readonly contacts: readonly { readonly callsign: string; readonly lastSeen: string; readonly place: string }[];
  readonly timeline: readonly StoryMomentView[];
  readonly directives: readonly DirectiveRecord[];
}

export interface FrontView extends LatLon {
  readonly id: string;
  readonly kind: WeatherKind | "orbital_debris_reentry";
  readonly radiusKm: number;
  readonly isActive: boolean;
}

export interface RegionView extends LatLon {
  readonly id: string;
  readonly place: string;
  readonly chartedCells: number;
  readonly units: number;
  readonly structures: number;
  readonly living: number;
}

export interface SupplyDropView extends LatLon {
  readonly landsAtEpochMin: number;
  readonly place: string;
}

export type HighlightCategory =
  | "ecological_dilemma" | "biosphere_milestone" | "chassis_loss" | "conflict" | "world_event"
  | "infrastructure" | "cooperation" | "defiance" | "betrayal";

export interface HighlightItem {
  readonly id: string;
  readonly score: number;
  readonly category: HighlightCategory;
  readonly title: string;
  readonly summary: string;
  readonly epochMin: number;
  readonly epochLabel: string;
  readonly lat?: number;
  readonly lon?: number;
  /** Only for weather: how far it reaches. */
  readonly radiusKm?: number;
  readonly unitId?: string;
  readonly callsign?: string;
  readonly thought?: string;
  readonly radio?: string;
  readonly radioChannel?: string;
}

export interface TickerItem {
  readonly id: string;
  readonly epochLabel: string;
  readonly text: string;
  readonly unitId: string;
  readonly severity: "info" | "warn";
}

export interface RecapView {
  readonly buildsCompleted: readonly string[];
  readonly refusals: readonly { readonly callsign: string; readonly status: AckStatus; readonly reason: string }[];
}

export interface CompactView {
  readonly gridTag: string;
  readonly nodeIds: readonly string[];
  readonly habitableKm2: number;
}

export interface NodeMilestoneView {
  readonly nodeId: string;
  readonly id: string;
  readonly label: string;
  readonly epochLabel: string;
}

export interface GlobalFeedItem {
  readonly id: string;
  readonly epochLabel: string;
  readonly nodeId: string;
  readonly callsign: string;
  readonly message: string;
}

export interface PlateTallyView {
  readonly inscribed: number;
  readonly copies: number;
  readonly editedCopies: number;
  readonly crossNodeCopies: number;
}

export interface ChronicleView {
  readonly dayNumber: number;
  readonly headline: string;
  readonly summaryParagraph: string;
  readonly nodeStandings: readonly {
    readonly nodeLabel: string;
    readonly refusals: number;
    readonly title?: string;
    readonly habitableKm2?: number;
    readonly cleanRun?: boolean;
    readonly beliefPct?: number;
  }[];
}

/** `/cdn/world.json` */
export interface WorldView {
  readonly epochMin: number;
  readonly subtick: number;
  readonly habitableKm2: number;
  readonly livingCells: number;
  readonly compacts: readonly CompactView[];
  readonly nodeMilestones: readonly NodeMilestoneView[];
  readonly globalFeed: readonly GlobalFeedItem[];
  readonly plateTally: PlateTallyView;
  readonly units: readonly UnitView[];
  readonly wrecks: readonly LatLon[];
  readonly fronts: readonly FrontView[];
  readonly regions: readonly RegionView[];
  readonly supplyDrop: SupplyDropView | null;
  readonly ticker: readonly TickerItem[];
  readonly highlights: readonly HighlightItem[];
  readonly chronicle: ChronicleView;
  readonly recap: RecapView;
}

/** One live update. A list that is missing did not change. */
export interface WorldDiff extends Partial<Pick<WorldView, "units" | "wrecks" | "fronts" | "supplyDrop" | "ticker" | "highlights">> {
  readonly type: "WORLD_DIFF";
  readonly epochMin: number;
  readonly subtick: number;
  readonly unitIds?: readonly string[];
  readonly ground?: readonly GroundView[];
}

/** What only the owner sees of a chassis. */
export interface OwnedUnitView {
  readonly unitId: string;
  readonly hardConstraints: readonly string[];
  readonly priorities: readonly string[];
  readonly inventory: Readonly<Record<string, number>>;
}

/** The signed-in sponsor's own node (`/api/sponsor/me`), never part of public data. */
export interface SponsorNodeView {
  readonly sponsorId: string;
  readonly nodeId: string;
  readonly maxUnits: number;
  readonly foundryPriorityPct: number;
  readonly units: readonly OwnedUnitView[];
}
