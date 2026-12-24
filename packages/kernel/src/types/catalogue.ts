import type {
  LoadoutId,
  MaterialId,
  MaterialRecord,
  RetrofitId,
} from "./materials";

export type PowerProducerKind = "solar" | "wind" | "geothermal" | "fuel_burn";

export interface PowerProducerChannelSpec {
  readonly type: "PowerProducer";
  readonly kind: PowerProducerKind;
  readonly baseKw: number;
  readonly fuelMaterial?: MaterialId;
  readonly fallbackFuelMaterial?: MaterialId;
  readonly fuelKgPerHour?: number;
}

export interface PowerStorageChannelSpec {
  readonly type: "PowerStorage";
  readonly capacityKwh: number;
  readonly chargeKw: number;
  readonly dischargeKw: number;
}

export interface EmissionChannelSpec {
  readonly type: "Emission";
  readonly pollutantRatePerHour: number;
  readonly downwindMultiplier: number;
  readonly biomassDecayPerHour: number;
}

export interface SoilRemediationChannelSpec {
  readonly type: "SoilRemediation";
  readonly soilGainPerHour: number;
  readonly chemKgPerHour: number;
  readonly waterKgPerHour: number;
  readonly powerKw: number;
}

export interface BiomassGrowthChannelSpec {
  readonly type: "BiomassGrowth";
  readonly minSoilHealth: number;
  readonly biomassGainPerHour: number;
  readonly waterKgPerHour: number;
  readonly powerKw: number;
  readonly stormHeatPowerKw: number;
  readonly offshootMinBiomass: number;
  readonly offshootYieldPerHour: number;
  /** Acid from the sky cannot take the cover below this while the hood stands. */
  readonly hoodedCover: number;
}

export interface DepotStorageChannelSpec {
  readonly type: "DepotStorage";
  readonly capacityKg: number;
  /** How far its locker calls out the offers in it between flat ground and flat ground, for each mark. */
  readonly offerKm: number;
}

export interface ShelterRetrofitBayChannelSpec {
  readonly type: "ShelterRetrofitBay";
  readonly bays: number;
  readonly stormProtectionFactor: number;
  /** How much of that holds while the bay has no power: walls stand, seals do not. */
  readonly unpoweredShare: number;
  readonly idlePowerKw: number;
}

export interface RfRelayChannelSpec {
  readonly type: "RfRelay";
  /** Between flat ground and flat ground; height comes on top. */
  readonly rangeKm: number;
  readonly upkeepKw: number;
  /** How long it keeps the public calls it sent on. */
  readonly keepsHours: number;
}

export interface SensorPrecursorChannelSpec {
  readonly type: "SensorPrecursor";
  readonly scanRadiusHexes: number;
  readonly precursorLeadHours: number;
  readonly upkeepKw: number;
}

export interface WaterCondenserChannelSpec {
  readonly type: "WaterCondenser";
  readonly waterKgPerHour: number;
  readonly monsoonMultiplier: number;
  readonly powerKw: number;
}

/** A mast: feeds its cell and the cells beside it, and hangs on other masts. */
export interface PowerLineChannelSpec {
  readonly type: "PowerLine";
  /** The longest wire it carries to the next mast. */
  readonly spanKm: number;
}

/** A tower whose high voltage pulls acid droplets and dust out of the air over its cell and the cells beside it. */
export interface AirFilterChannelSpec {
  readonly type: "AirFilter";
  /** Two fields join over the ground between them up to here. */
  readonly spanKm: number;
  /** What it draws in clear air, and under undiluted acid or dust. */
  readonly idleKw: number;
  readonly loadKw: number;
  /** Charge of its own capacitors, for the hours without sun. */
  readonly reserveKwh: number;
  /** How fast a full field takes acid out of vapour: the share left falls as exp(-this × km). */
  readonly acidPerKm: number;
  /** What it washes down under undiluted acid, and out of the everyday haze. */
  readonly residueKgPerHour: number;
  readonly hazeKgPerHour: number;
  /** Full, it takes nothing out of the air any more. */
  readonly holdsKg: number;
}

export interface AutoDiggerChannelSpec {
  readonly type: "AutoDigger";
  readonly kgPerHour: number;
  readonly powerKw: number;
}

export interface WorkshopChannelSpec {
  readonly type: "Workshop";
  readonly makes: MaterialId;
  /** Kilograms that go into one unit. */
  readonly takes: MaterialRecord;
  readonly hoursPerUnit: number;
  readonly powerKw: number;
  /** What the rest of the weight ends up as, on the ground. */
  readonly offcuts: MaterialId;
}

export type EffectChannelSpec =
  | PowerProducerChannelSpec
  | PowerStorageChannelSpec
  | EmissionChannelSpec
  | SoilRemediationChannelSpec
  | BiomassGrowthChannelSpec
  | DepotStorageChannelSpec
  | ShelterRetrofitBayChannelSpec
  | RfRelayChannelSpec
  | SensorPrecursorChannelSpec
  | WaterCondenserChannelSpec
  | PowerLineChannelSpec
  | AirFilterChannelSpec
  | AutoDiggerChannelSpec
  | WorkshopChannelSpec;

export interface StructureDesignSpec {
  readonly id: string;
  readonly name: string;
  readonly bom: MaterialRecord;
  readonly buildMinutes: number;
  readonly buildStages: number;
  readonly requiresGeothermal?: boolean;
  /** Nobody builds it: it is what the pod of a new chassis leaves behind. */
  readonly comesWithPod?: true;
  /** What its tank holds when it comes down. */
  readonly arrivesWith?: MaterialRecord;
  /** Wears this many times faster than a structure that was built to stay. */
  readonly wearMult?: number;
  readonly channels: readonly EffectChannelSpec[];
}

export interface LoadoutSpec {
  readonly id: LoadoutId;
  readonly dryMassKg: number;
  readonly cargoCapacityKg: number;
  readonly extractSpeedMult: number;
  readonly extractWearMult: number;
  readonly buildSpeedMult: number;
  readonly repairEfficiencyBonus: number;
  readonly driveEfficiencyMult: number;
  readonly driveSpeedMult: number;
  readonly surveyRadiusHexes: number;
  readonly precursorLeadHours: number;
}

export interface RetrofitSpec {
  readonly id: RetrofitId;
  /** A fitted module weighs exactly what went into it. */
  readonly bom: MaterialRecord;
  readonly batteryCapDeltaKwh: number;
  readonly cargoCapDeltaKg: number;
  readonly stormWearMult: number;
  readonly stormPurgeMult: number;
  readonly driveSpeedMult: number;
  readonly loadedDrivePowerMult: number;
  readonly solarOutputW: number;
  readonly rfRangeKm: number;
  readonly rfPowerMult: number;
  readonly jamResistanceBonus: number;
}

export interface MaterialSpec {
  readonly id: MaterialId;
  readonly densityKgPerUnit: number;
  readonly isBase: boolean;
  /** Acid fog eats it where it lies in the open. */
  readonly isEatenByAcid: boolean;
}

export interface GreenHexThresholds {
  readonly soilHealth: number;
  readonly biomass: number;
  readonly airPurity: number;
  readonly clusterMinSize: number;
  readonly clusterMinBiomass: number;
}

/** What a chassis needs only to go on existing, and what brings back one that ran flat. */
export interface PowerSpec {
  readonly idleKw: number;
  readonly sealedKw: number;
  /** Charge at which a shut-down core can boot again. */
  readonly restartKwh: number;
  /** Each further producer of one kind on a cell takes this much of the sun, wind or heat of the others. */
  readonly crowding: number;
  /** What a parked chassis takes at most from the surplus of its own node. */
  readonly plugKw: number;
  /** The beacon of a flat chassis runs on a cell of its own, and calls this often. */
  readonly sosEveryMin: number;
  readonly electrolyte: ElectrolyteSpec;
}

/** Charge that can be carried: a liquid that keeps it, weighs the same full or spent, and is filled again wherever current is left over. */
export interface ElectrolyteSpec {
  readonly kwhPerKg: number;
  /** How fast the tank of one power structure fills it. */
  readonly fillKw: number;
  /** Part of the current that stays in it; the rest is heat. */
  readonly fillShare: number;
  /** Part of its charge that is gone after a day, wherever it is kept. */
  readonly leakPerDay: number;
}

/** What ground gives, how it tires, and what living cover does for it. */
export interface GroundSpec {
  /** The last kilogram of a deposit takes this many times more than the first, on top. */
  readonly depthEffort: number;
  /** Fresh water that wells up under living cover, and where it stops. */
  readonly springKgPerHour: number;
  readonly springFullKg: number;
  /** Share of its acid that vapour loses with each kilometre over full cover. */
  readonly filterPerKm: number;
  /** Every further kind of plant makes the cover catch this much more. */
  readonly mixedKindBonus: number;
  /** How fast full cover clears the air over it. */
  readonly airPerHour: number;
  /** How clean the air becomes under a full field. */
  readonly filteredAir: number;
}

/** The acid a filter took out of the air does not vanish. */
export interface ResidueSpec {
  /** What seeps out of a heap in the open, and what each kilogram does to the soil under it. */
  readonly leachKgPerHour: number;
  readonly soilPerKg: number;
  readonly tailingsPerKg: number;
  /** Kilograms one kilogram of neutralizer_chem binds into harmless filler, and how fast. */
  readonly boundPerChemKg: number;
  readonly bindKgPerHour: number;
}

/** How fast made things fade, and what it takes to keep, open or take apart one. */
export interface WearSpec {
  readonly structurePctPerHour: number;
  readonly hullPctPerHour: number;
  /** A sealed chassis wears by this much of the usual rate. */
  readonly sealedHullFactor: number;
  readonly stormFactor: number;
  readonly livingGroundFactor: number;
  readonly wreckLastsHours: number;
  /** Steel for a repair from 0 to 100 %, as a share of what the structure weighs. */
  readonly repairSteelShare: number;
  readonly hullSteelKgPerPct: number;
  /** Part of the materials that comes loose when a structure ends, whoever or whatever ended it. */
  readonly recoveredShare: number;
  readonly dismantleMinPerKg: number;
  /** Weight of steel one forcing job ruins. */
  readonly forcedKgPerJob: number;
  readonly traceLastsHours: number;
}

type Range = readonly [number, number];

/** How often acid fog comes, how it moves and what it does. */
export interface FogSpec {
  readonly firstDelayHours: Range;
  /** Between two banks for one district of worked ground. */
  readonly everyHours: Range;
  readonly radiusKm: Range;
  /** How high a bank reaches over the low ground it lies on. */
  readonly depthM: Range;
  readonly kmPerHour: Range;
  /** How far upwind of the worked ground it rises. */
  readonly approachKm: Range;
  /** No bank rises for ground that another is still crossing, or has left by less than this. */
  readonly apartKm: number;
  /** Its course passes a worked cell at most this far from the middle. */
  readonly missKm: number;
  /** Behind a filtered field the vapour flows together again over this distance. */
  readonly closesInKm: number;
  /** Bare eyes make out its edge from here. */
  readonly sightKm: number;
  readonly hullPctPerHour: number;
  /** Closed hatches let this much of the harm through, in fog and in dust fronts. */
  readonly sealedFactor: number;
  readonly filmPerHour: number;
  /** What a full film takes from the hull until it is washed off. */
  readonly filmHullPctPerHour: number;
  /** Fresh water that washes a full film off. */
  readonly washWaterKg: number;
  readonly structurePctPerHour: number;
  readonly openGoodsLossPerHour: number;
  /** What undiluted fog burns off living cover of one kind; mixed cover shares the loss. */
  readonly coverLossPerHour: number;
}

export interface CatalogueData {
  readonly materials: Readonly<Record<MaterialId, MaterialSpec>>;
  readonly loadouts: Readonly<Record<LoadoutId, LoadoutSpec>>;
  readonly retrofits: Readonly<Record<RetrofitId, RetrofitSpec>>;
  readonly designs: Readonly<Record<string, StructureDesignSpec>>;
  readonly greenHexThresholds: GreenHexThresholds;
  readonly ground: GroundSpec;
  readonly power: PowerSpec;
  readonly wear: WearSpec;
  readonly fog: FogSpec;
  readonly residue: ResidueSpec;
}
