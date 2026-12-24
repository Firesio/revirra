/** The public data of the world: the snapshot, the live changes and what is read on demand. */

import * as z from "zod/mini";
import { latLon, openName, type DeepReadonly } from "./common.ts";

const loadout = openName<"EXTRACTOR" | "HAULER" | "BUILDER" | "SURVEYOR">();
const weather = openName<"clear" | "acid_dust_front" | "acid_monsoon" | "thermal_inversion" | "acid_fog">();
const retrofit = openName<"aux_battery" | "acid_plating" | "solar_canopy" | "high_gain_rf" | "cargo_rack_ext">();
const ack = openName<"ACCEPT" | "DEFER" | "MODIFY" | "DECLINE">();

export const poiKindName = openName<
  | "bio_vault" | "geothermal_vent" | "clean_spring" | "tech_ruin" | "urban_ruin"
  | "refinery_slag" | "fordable_ruin" | "black_box" | "alkaline_ridge" | "orbital_debris_crater" | "supply_drop_pod"
>();

export const structureTemplateName = openName<
  | "solar_pad" | "slag_burner" | "geothermal_tap" | "wind_turbine" | "battery_bank" | "radio_relay" | "soil_neutralizer"
  | "seed_bed" | "shelter_repair_bay" | "storage_depot" | "sensor_mast" | "water_condenser" | "landing_pad"
  | "power_line" | "auto_digger" | "parts_workshop" | "filter_tower" | "pod_shell"
>();

const structure = z.object({
  id: z.string(),
  template: structureTemplateName,
  ownerUnitId: z.string(),
  ownerNodeId: z.string(),
  tier: z.custom<1 | 2 | 3>((value) => typeof value === "number"),
  allowedNodes: z.array(z.string()),
  gridTag: z.optional(z.string()),
  /** Kept shut to nodes that are not allowed. */
  isLocked: z.optional(z.boolean()),
  status: openName<"IN_PROGRESS" | "OPERATIONAL" | "FAULTED">(),
  progressPct: z.number(),
  integrityPct: z.number(),
  /** Colour of the node that built it. */
  color: z.optional(z.string()),
  /** When it was finished, while the ground still remembers. */
  builtAtMin: z.optional(z.number()),
  /** Sound, but without the power or fuel it runs on. */
  isIdle: z.optional(z.boolean()),
  /** Compass bearing its smoke drifts towards, while it burns. */
  smokeDeg: z.optional(z.number()),
  /** In steps of ten: how full a battery bank is, or how much of its field a filter tower holds. */
  levelPct: z.optional(z.number()),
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
  /** Kinds of seed the plants here came from. */
  flora: z.optional(z.array(z.string())),
  structures: z.array(structure),
  groundItems: z.optional(z.record(z.string(), z.number())),
  depositTags: z.optional(z.array(z.string())),
  /** Scarce materials worth digging for, as levels only, and who dug here last. */
  deposits: z.optional(z.array(z.object({ material: z.string(), level: openName<"plenty" | "some" | "nearly_gone">(), diggerColor: z.optional(z.string()) }))),
  /** What robots said about this place, newest first. */
  marks: z.optional(z.array(z.object({ id: z.string(), who: z.string(), color: z.string(), text: z.string(), at: z.string(), epochMin: z.number(), isInternal: z.boolean() }))),
  poi: z.optional(z.object({ kind: poiKindName, intactCryoCore: z.optional(z.boolean()), bioSamplesRemaining: z.optional(z.number()), seedKind: z.optional(z.string()), leadsTo: z.optional(poiKindName) })),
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
  /** Those it was addressed to and who heard it. */
  latestRadioTo: z.optional(z.array(z.string())),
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

const reading = z.object({
  kind: openName<
    | "output_kw" | "daylight" | "wind_ms" | "ground_heat" | "undisturbed" | "fuel_kg_h" | "fallout"
    | "charge_kwh" | "bus_cells" | "span_km" | "field" | "air_load" | "draw_kw" | "reserve_kwh" | "residue_kg"
    | "range_km" | "kept_calls" | "lead_hours" | "places" | "stock_kg" | "dig_kg_h" | "bench_hours" | "water_kg_h"
    | "tank_kwh" | "soil" | "soil_needed" | "tailings" | "plants" | "seed_kinds"
  >(),
  amount: z.number(),
  /** The end of the scale. What is held is given to a tenth of it, never exactly (O-10). */
  most: z.optional(z.number()),
  material: z.optional(z.string()),
});

/** The ground a structure works on: charted cells, or a circle. */
const reach = z.object({
  kind: openName<"power" | "field" | "radio" | "warning" | "soil" | "plants" | "smoke">(),
  cells: z.array(z.string()),
  radiusKm: z.optional(z.number()),
});

/** `/cdn/structures/<id>.json`: loaded only for the building somebody opened. */
export const structureDetailSchema = z.object({
  structureId: z.string(),
  readings: z.array(reading),
  reaches: z.array(reach),
  /** What its locker calls out to everybody in reach. */
  offers: z._default(z.array(z.object({ offerId: z.string(), gives: z.string(), wants: z.string(), sellerNodeId: z.string() })), []),
});

/** `/cdn/ground/<region>.json` */
export const groundRegionSchema = z.object({ region: z.string(), ground: z.array(ground) });

export const frontKindName = openName<"clear" | "acid_dust_front" | "acid_monsoon" | "thermal_inversion" | "acid_fog" | "orbital_debris_reentry" | "subsurface_collapse">();

const front = z.object({
  ...latLon.shape,
  id: z.string(),
  kind: frontKindName,
  radiusKm: z.number(),
  /** Only fog: how high it stands over the low ground. */
  depthM: z.optional(z.number()),
  isActive: z.boolean(),
  /** Only what drifts: compass bearing and speed. */
  towardDeg: z.optional(z.number()),
  kmPerHour: z.optional(z.number()),
});

/** The ground whose air one node filters, as cell ids: under a full field, and under one that is low on current. */
const territory = z.object({ nodeId: z.string(), color: z.string(), full: z.array(z.string()), weak: z.array(z.string()) });

const mast = z.object({ ...latLon.shape, h3Index: z.string(), structureId: z.string() });
/** Two masts on one wire, live while something feeds them, or two filter towers whose fields join. */
const wire = z.object({ kind: openName<"power" | "field">(), from: mast, to: mast, isLive: z.boolean() });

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
    | "infrastructure" | "cooperation" | "defiance" | "trade" | "taken" | "survival"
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

/** Goods or power that passed between two chassis: the map shows them on their way. */
const deal = z.object({
  ...latLon.shape,
  id: z.string(),
  /** `shared` stays within one node; `charge` is power, in either case. */
  kind: openName<"trade" | "gift" | "shared" | "taken" | "charge">(),
  /** The whole of it in one sentence. */
  title: z.string(),
  epochMin: z.number(),
  epochLabel: z.string(),
  isInternal: z.boolean(),
  /** Who acted: gave, took or charged. */
  byUnitId: z.string(),
  by: z.string(),
  toUnitId: z.string(),
  to: z.string(),
  /** `9 kg copper`; the material alone is for its picture. */
  goods: z.optional(z.string()),
  material: z.optional(z.string()),
  /** What came back in a trade. */
  returned: z.optional(z.string()),
  returnedMaterial: z.optional(z.string()),
  /** Goods were taken off the ground or out of a store, not out of somebody's hands. */
  isFromGround: z.optional(z.boolean()),
});

/** What two nodes have had to do with each other so far. */
const relation = z.object({
  nodeIds: z.array(z.string()),
  talks: z.number(),
  trades: z.number(),
  acts: z.array(z.object({ byNodeId: z.string(), act: openName<"gift" | "taken" | "woken" | "harm">(), times: z.number() })),
  lastAt: z.string(),
});

const tickerItem = z.object({
  id: z.string(),
  epochLabel: z.string(),
  text: z.string(),
  unitId: z.string(),
  severity: openName<"info" | "warn">(),
  epochMin: z.optional(z.number()),
  /** Chassis that heard it and were called by name. */
  to: z.optional(z.array(z.string())),
  /** Who could hear it: its own node, anybody in range, or those on a private channel. */
  audience: z.optional(openName<"node" | "open" | "private">()),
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
  territories: z.array(territory),
  wires: z.array(wire),
  regions: z.array(region),
  supplyDrop: z.nullable(supplyDrop),
  ticker: z.array(tickerItem),
  highlights: z.array(highlight),
  relations: z.optional(z.array(relation)),
  deals: z.optional(z.array(deal)),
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
  territories: z.optional(z.array(territory)),
  wires: z.optional(z.array(wire)),
  supplyDrop: z.optional(z.nullable(supplyDrop)),
  ticker: z.optional(z.array(tickerItem)),
  highlights: z.optional(z.array(highlight)),
  relations: z.optional(z.array(relation)),
  /** Only the newest: a viewer adds them to those it has. The same holds for `ticker`. */
  deals: z.optional(z.array(deal)),
});

export type WorldView = DeepReadonly<z.infer<typeof worldSchema>>;
export type WorldDiff = DeepReadonly<z.infer<typeof worldDiffSchema>>;
export type GroundRegion = DeepReadonly<z.infer<typeof groundRegionSchema>>;
export type UnitDetail = DeepReadonly<z.infer<typeof unitDetailSchema>>;
export type StructureDetail = DeepReadonly<z.infer<typeof structureDetailSchema>>;
export type ReadingView = StructureDetail["readings"][number];
export type ReachView = StructureDetail["reaches"][number];

export type GroundView = DeepReadonly<z.infer<typeof ground>>;
export type UnitView = DeepReadonly<z.infer<typeof unit>>;
export type StructureView = DeepReadonly<z.infer<typeof structure>>;
export type PlateView = DeepReadonly<z.infer<typeof plate>>;
export type TransitView = DeepReadonly<z.infer<typeof transit>>;
export type StoryMomentView = DeepReadonly<z.infer<typeof storyMoment>>;
export type DirectiveRecord = DeepReadonly<z.infer<typeof directive>>;
export type FrontView = DeepReadonly<z.infer<typeof front>>;
export type TerritoryView = DeepReadonly<z.infer<typeof territory>>;
export type WireView = DeepReadonly<z.infer<typeof wire>>;
export type RegionView = DeepReadonly<z.infer<typeof region>>;
export type HighlightItem = DeepReadonly<z.infer<typeof highlight>>;
export type RelationView = DeepReadonly<z.infer<typeof relation>>;
export type DealView = DeepReadonly<z.infer<typeof deal>>;
export type DepositView = NonNullable<GroundView["deposits"]>[number];
export type PlaceMarkView = NonNullable<GroundView["marks"]>[number];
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
