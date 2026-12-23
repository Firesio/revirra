/** The public data of the world: the snapshot, the live changes and what is read on demand. */

import * as z from "zod/mini";
import { latLon, openName, type DeepReadonly } from "./common.ts";

const loadout = openName<"EXTRACTOR" | "HAULER" | "BUILDER" | "SURVEYOR">();
const weather = openName<"clear" | "acid_dust_front" | "acid_monsoon" | "thermal_inversion">();
const retrofit = openName<"aux_battery" | "acid_plating" | "solar_canopy" | "high_gain_rf" | "cargo_rack_ext">();
const ack = openName<"ACCEPT" | "DEFER" | "MODIFY" | "DECLINE">();

export const poiKindName = openName<
  | "bio_vault" | "geothermal_vent" | "clean_spring" | "tech_ruin" | "urban_ruin"
  | "refinery_slag" | "fordable_ruin" | "black_box" | "alkaline_ridge" | "orbital_debris_crater" | "supply_drop_pod"
>();

export const structureTemplateName = openName<
  | "solar_pad" | "slag_burner" | "geothermal_tap" | "wind_turbine" | "battery_bank" | "radio_relay" | "soil_neutralizer"
  | "seed_bed" | "shelter_repair_bay" | "storage_depot" | "sensor_mast" | "water_condenser" | "landing_pad"
>();

const structure = z.object({
  id: z.string(),
  template: structureTemplateName,
  ownerUnitId: z.string(),
  ownerNodeId: z.string(),
  tier: z.custom<1 | 2 | 3>((value) => typeof value === "number"),
  allowedNodes: z.array(z.string()),
  gridTag: z.optional(z.string()),
  status: openName<"IN_PROGRESS" | "OPERATIONAL" | "FAULTED">(),
  progressPct: z.number(),
  integrityPct: z.number(),
});

/** An inscribed steel plate and where its text came from. */
const plate = z.object({
  id: z.string(),
  text: z.string(),
  maker: z.string(),
  generation: z.number(),
  conditionPct: z.number(),
  madeAt: z.string(),
  structureId: z.optional(z.string()),
  copyOfMaker: z.optional(z.string()),
});

/** Charted ground. Everything else about a place comes from the terrain tiles. */
const ground = z.object({
  ...latLon.shape,
  h3Index: z.string(),
  biome: z.string(),
  soilHealth: z.number(),
  biomass: z.number(),
  airPurity: z.number(),
  living: z.optional(z.boolean()),
  territoryNodeId: z.optional(z.string()),
  territoryColor: z.optional(z.string()),
  structures: z.array(structure),
  groundItems: z.optional(z.record(z.string(), z.number())),
  depositTags: z.optional(z.array(z.string())),
  poi: z.optional(z.object({ kind: poiKindName, intactCryoCore: z.optional(z.boolean()), bioSamplesRemaining: z.optional(z.number()) })),
  plates: z.optional(z.array(plate)),
  /** Who did what here, newest first. */
  traces: z.optional(z.array(z.object({ who: z.string(), act: z.string(), at: z.string() }))),
});

const taskProgress = z.object({
  tool: z.string(),
  remainingMin: z.number(),
  totalMin: z.number(),
  /** Where a drive ends, and the next cell on the way there. */
  target: z.optional(latLon),
  leg: z.optional(latLon),
  detail: z.optional(z.string()),
});

const transit = z.object({ from: latLon, to: latLon, launchedAtEpochMin: z.number(), landsAtEpochMin: z.number() });

/** What everybody watching knows about a chassis. */
const unit = z.object({
  ...latLon.shape,
  unitId: z.string(),
  nodeId: z.string(),
  color: z.string(),
  gridTag: z.optional(z.string()),
  callsign: z.string(),
  sponsorTag: z.string(),
  loadout,
  h3Index: z.string(),
  place: z.string(),
  weather,
  transit: z.optional(transit),
  batteryKwh: z.number(),
  batteryMaxKwh: z.number(),
  hullPct: z.number(),
  cargoKg: z.number(),
  cargoCapKg: z.number(),
  visor: openName<"active" | "analyzing" | "low-power" | "sealed-standby" | "blackout">(),
  auxRetrofits: z.array(z.nullable(retrofit)),
  taskProgress: z.optional(taskProgress),
  latestThought: z.optional(z.string()),
  latestRadio: z.optional(z.string()),
  latestRadioChannel: z.optional(z.string()),
  latestRadioAtMin: z.optional(z.number()),
});

const storyMoment = z.object({
  id: z.string(),
  epochLabel: z.string(),
  /** What it set out to do in that moment, already in viewer wording. */
  action: z.optional(z.string()),
  thought: z.string(),
  radio: z.optional(z.string()),
  radioChannel: z.optional(z.string()),
});

const directive = z.object({
  id: z.string(),
  sentAt: z.string(),
  text: z.string(),
  status: openName<"ACCEPT" | "DEFER" | "MODIFY" | "DECLINE" | "PENDING">(),
  reason: z.string(),
});

/** `/cdn/units/<id>.json`: loaded only for the chassis somebody opened. */
export const unitDetailSchema = z.object({
  unitId: z.string(),
  plates: z.array(plate),
  contacts: z.array(z.object({ callsign: z.string(), lastSeen: z.string(), place: z.string() })),
  timeline: z.array(storyMoment),
  directives: z.array(directive),
});

/** `/cdn/ground/<region>.json` */
export const groundRegionSchema = z.object({ region: z.string(), ground: z.array(ground) });

export const frontKindName = openName<"clear" | "acid_dust_front" | "acid_monsoon" | "thermal_inversion" | "orbital_debris_reentry" | "subsurface_collapse">();

const front = z.object({
  ...latLon.shape,
  id: z.string(),
  kind: frontKindName,
  radiusKm: z.number(),
  isActive: z.boolean(),
});

const region = z.object({
  ...latLon.shape,
  id: z.string(),
  place: z.string(),
  chartedCells: z.number(),
  units: z.number(),
  structures: z.number(),
  living: z.number(),
});

const supplyDrop = z.object({ ...latLon.shape, landsAtEpochMin: z.number(), place: z.string() });

const highlight = z.object({
  id: z.string(),
  score: z.number(),
  category: openName<
    | "ecological_dilemma" | "biosphere_milestone" | "chassis_loss" | "conflict" | "world_event"
    | "infrastructure" | "cooperation" | "defiance"
  >(),
  title: z.string(),
  summary: z.string(),
  epochMin: z.number(),
  epochLabel: z.string(),
  lat: z.optional(z.number()),
  lon: z.optional(z.number()),
  /** Only for weather: how far it reaches. */
  radiusKm: z.optional(z.number()),
  unitId: z.optional(z.string()),
  callsign: z.optional(z.string()),
  thought: z.optional(z.string()),
  radio: z.optional(z.string()),
  radioChannel: z.optional(z.string()),
});

const tickerItem = z.object({
  id: z.string(),
  epochLabel: z.string(),
  text: z.string(),
  unitId: z.string(),
  severity: openName<"info" | "warn">(),
});

const recap = z.object({
  buildsCompleted: z.array(z.string()),
  refusals: z.array(z.object({ callsign: z.string(), status: ack, reason: z.string() })),
});

const compact = z.object({ gridTag: z.string(), nodeIds: z.array(z.string()), habitableKm2: z.number() });

const nodeMilestone = z.object({ nodeId: z.string(), id: z.string(), label: z.string(), epochLabel: z.string() });

const globalFeedItem = z.object({ id: z.string(), epochLabel: z.string(), nodeId: z.string(), callsign: z.string(), message: z.string() });

const plateTally = z.object({ inscribed: z.number(), copies: z.number(), editedCopies: z.number(), crossNodeCopies: z.number() });

const chronicle = z.object({
  dayNumber: z.number(),
  headline: z.string(),
  summaryParagraph: z.string(),
  nodeStandings: z.array(z.object({
    nodeLabel: z.string(),
    refusals: z.number(),
    title: z.optional(z.string()),
    habitableKm2: z.optional(z.number()),
    cleanRun: z.optional(z.boolean()),
  })),
});

/** `/cdn/world.json` */
export const worldSchema = z.object({
  epochMin: z.number(),
  subtick: z.number(),
  habitableKm2: z.number(),
  livingCells: z.number(),
  compacts: z.array(compact),
  nodeMilestones: z.array(nodeMilestone),
  globalFeed: z.array(globalFeedItem),
  plateTally,
  units: z.array(unit),
  wrecks: z.array(latLon),
  fronts: z.array(front),
  regions: z.array(region),
  supplyDrop: z.nullable(supplyDrop),
  ticker: z.array(tickerItem),
  highlights: z.array(highlight),
  chronicle,
  recap,
});

/** One message of `/ws/spectator`. A list that is missing did not change. */
export const worldDiffSchema = z.object({
  type: z.literal("WORLD_DIFF"),
  epochMin: z.number(),
  subtick: z.number(),
  units: z.optional(z.array(unit)),
  unitIds: z.optional(z.array(z.string())),
  ground: z.optional(z.array(ground)),
  wrecks: z.optional(z.array(latLon)),
  fronts: z.optional(z.array(front)),
  supplyDrop: z.optional(z.nullable(supplyDrop)),
  ticker: z.optional(z.array(tickerItem)),
  highlights: z.optional(z.array(highlight)),
});

export type WorldView = DeepReadonly<z.infer<typeof worldSchema>>;
export type WorldDiff = DeepReadonly<z.infer<typeof worldDiffSchema>>;
export type GroundRegion = DeepReadonly<z.infer<typeof groundRegionSchema>>;
export type UnitDetail = DeepReadonly<z.infer<typeof unitDetailSchema>>;

export type GroundView = DeepReadonly<z.infer<typeof ground>>;
export type UnitView = DeepReadonly<z.infer<typeof unit>>;
export type StructureView = DeepReadonly<z.infer<typeof structure>>;
export type PlateView = DeepReadonly<z.infer<typeof plate>>;
export type TransitView = DeepReadonly<z.infer<typeof transit>>;
export type StoryMomentView = DeepReadonly<z.infer<typeof storyMoment>>;
export type DirectiveRecord = DeepReadonly<z.infer<typeof directive>>;
export type FrontView = DeepReadonly<z.infer<typeof front>>;
export type RegionView = DeepReadonly<z.infer<typeof region>>;
export type HighlightItem = DeepReadonly<z.infer<typeof highlight>>;
export type TickerItem = DeepReadonly<z.infer<typeof tickerItem>>;
export type CompactView = DeepReadonly<z.infer<typeof compact>>;
export type NodeMilestoneView = DeepReadonly<z.infer<typeof nodeMilestone>>;
export type GlobalFeedItem = DeepReadonly<z.infer<typeof globalFeedItem>>;
export type PlateTallyView = DeepReadonly<z.infer<typeof plateTally>>;
export type ChronicleView = DeepReadonly<z.infer<typeof chronicle>>;

export type StructureTemplate = StructureView["template"];
export type StructureTier = StructureView["tier"];
export type LoadoutId = UnitView["loadout"];
export type WeatherKind = UnitView["weather"];
export type VisorState = UnitView["visor"];
export type AuxRetrofitId = NonNullable<UnitView["auxRetrofits"][number]>;
export type PoiKind = NonNullable<GroundView["poi"]>["kind"];
