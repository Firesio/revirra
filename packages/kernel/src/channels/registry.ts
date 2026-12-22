import type {
  BiomassGrowthChannelSpec,
  CatalogueData,
  DepotStorageChannelSpec,
  DomainEvent,
  EffectChannelSpec,
  EmissionChannelSpec,
  H3Index,
  HexCell,
  PowerProducerChannelSpec,
  PowerStorageChannelSpec,
  RfRelayChannelSpec,
  SensorPrecursorChannelSpec,
  ShelterRetrofitBayChannelSpec,
  SoilRemediationChannelSpec,
  StructureInstance,
  WaterCondenserChannelSpec,
  WorldState,
} from "../types/index";

export interface EmissionRecord {
  readonly sourceStructureId: string;
  readonly ownerAgentId: string;
  readonly originH3: H3Index;
  readonly pollutantDelta: number;
  readonly downwindMultiplier: number;
  readonly biomassDecayDelta: number;
}

export interface HexChannelAccumulator {
  generatedKw: number;
  demandKw: number;
  storageAvailableKwh: number;
  storageStructures: Array<{
    structure: StructureInstance;
    spec: PowerStorageChannelSpec;
  }>;
  stormProtectionFactor: number;
  rfRelayRangeKm: number;
  sensorPrecursorLeadHours: number;
  forensicAttributionBonus: number;
  hasTier2Producer?: boolean;
  emissions: EmissionRecord[];
}

export interface ChannelContext {
  readonly state: WorldState;
  readonly structure: StructureInstance;
  readonly cell: HexCell;
  readonly catalogue: CatalogueData;
  readonly dtHours: number;
  readonly hexPool: HexChannelAccumulator;
  readonly events: DomainEvent[];
}

export interface ChannelHandlerMap {
  PowerProducer: (spec: PowerProducerChannelSpec, ctx: ChannelContext) => void;
  PowerStorage: (spec: PowerStorageChannelSpec, ctx: ChannelContext) => void;
  Emission: (spec: EmissionChannelSpec, ctx: ChannelContext) => void;
  SoilRemediation: (
    spec: SoilRemediationChannelSpec,
    ctx: ChannelContext,
  ) => void;
  BiomassGrowth: (spec: BiomassGrowthChannelSpec, ctx: ChannelContext) => void;
  DepotStorage: (spec: DepotStorageChannelSpec, ctx: ChannelContext) => void;
  ShelterRetrofitBay: (
    spec: ShelterRetrofitBayChannelSpec,
    ctx: ChannelContext,
  ) => void;
  RfRelay: (spec: RfRelayChannelSpec, ctx: ChannelContext) => void;
  SensorPrecursor: (
    spec: SensorPrecursorChannelSpec,
    ctx: ChannelContext,
  ) => void;
  WaterCondenser: (
    spec: WaterCondenserChannelSpec,
    ctx: ChannelContext,
  ) => void;
}

export class ChannelRegistry {
  private readonly handlers: Partial<ChannelHandlerMap>;

  constructor(initial?: Partial<ChannelHandlerMap>) {
    this.handlers = initial ? { ...initial } : {};
  }

  register<K extends keyof ChannelHandlerMap>(
    channelType: K,
    handler: ChannelHandlerMap[K],
  ): void {
    this.handlers[channelType] = handler;
  }

  dispatch(spec: EffectChannelSpec, ctx: ChannelContext): void {
    switch (spec.type) {
      case "PowerProducer":
        this.handlers.PowerProducer?.(spec, ctx);
        return;
      case "PowerStorage":
        this.handlers.PowerStorage?.(spec, ctx);
        return;
      case "Emission":
        this.handlers.Emission?.(spec, ctx);
        return;
      case "SoilRemediation":
        this.handlers.SoilRemediation?.(spec, ctx);
        return;
      case "BiomassGrowth":
        this.handlers.BiomassGrowth?.(spec, ctx);
        return;
      case "DepotStorage":
        this.handlers.DepotStorage?.(spec, ctx);
        return;
      case "ShelterRetrofitBay":
        this.handlers.ShelterRetrofitBay?.(spec, ctx);
        return;
      case "RfRelay":
        this.handlers.RfRelay?.(spec, ctx);
        return;
      case "SensorPrecursor":
        this.handlers.SensorPrecursor?.(spec, ctx);
        return;
      case "WaterCondenser":
        this.handlers.WaterCondenser?.(spec, ctx);
        return;
    }
  }
}

export function createHexAccumulator(): HexChannelAccumulator {
  return {
    generatedKw: 0,
    demandKw: 0,
    storageAvailableKwh: 0,
    storageStructures: [],
    stormProtectionFactor: 0,
    rfRelayRangeKm: 0,
    sensorPrecursorLeadHours: 0,
    forensicAttributionBonus: 0,
    emissions: [],
  };
}
