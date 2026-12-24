import type {
  AirFilterChannelSpec,
  AutoDiggerChannelSpec,
  BiomassGrowthChannelSpec,
  CatalogueData,
  DepotStorageChannelSpec,
  DomainEvent,
  EffectChannelSpec,
  EmissionChannelSpec,
  H3Index,
  HexCell,
  PowerLineChannelSpec,
  PowerProducerChannelSpec,
  PowerStorageChannelSpec,
  RfRelayChannelSpec,
  SensorPrecursorChannelSpec,
  ShelterRetrofitBayChannelSpec,
  SoilRemediationChannelSpec,
  StructureInstance,
  WaterCondenserChannelSpec,
  WorkshopChannelSpec,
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
  /** Capacitors that take what is left over; nobody else draws on them. */
  reserves: Array<{ structure: StructureInstance; spec: AirFilterChannelSpec }>;
  /** How much of a storm each shelter keeps off, by its id. */
  shelterFactors: Record<string, number>;
  sensorPrecursorLeadHours: number;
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
  AirFilter: (spec: AirFilterChannelSpec, ctx: ChannelContext) => void;
  AutoDigger: (spec: AutoDiggerChannelSpec, ctx: ChannelContext) => void;
  Workshop: (spec: WorkshopChannelSpec, ctx: ChannelContext) => void;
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
      default:
        this.dispatchMachine(spec, ctx);
    }
  }

  /** A power line does nothing by itself: which ground it feeds is settled before the channels run. */
  private dispatchMachine(spec: AirFilterChannelSpec | AutoDiggerChannelSpec | WorkshopChannelSpec | PowerLineChannelSpec, ctx: ChannelContext): void {
    if (spec.type === "AirFilter") this.handlers.AirFilter?.(spec, ctx);
    if (spec.type === "AutoDigger") this.handlers.AutoDigger?.(spec, ctx);
    if (spec.type === "Workshop") this.handlers.Workshop?.(spec, ctx);
  }
}

/** What is still free on the bus for another consumer. */
export function availableKw({ hexPool, dtHours }: ChannelContext): number {
  return hexPool.generatedKw + hexPool.storageAvailableKwh / Math.max(dtHours, 0.001) - hexPool.demandKw;
}

export function createHexAccumulator(): HexChannelAccumulator {
  return {
    generatedKw: 0,
    demandKw: 0,
    storageAvailableKwh: 0,
    storageStructures: [],
    reserves: [],
    shelterFactors: {},
    sensorPrecursorLeadHours: 0,
    emissions: [],
  };
}
