import type {
  ChannelRegistry,
  EmissionRecord,
  HexChannelAccumulator,
} from "../channels/index";
import { createHexAccumulator } from "../channels/index";
import { fillReserves } from "../channels/air-filter-channel";
import { fillBus } from "../helpers/cell-bus";
import { fillTanks } from "../helpers/electrolyte";
import { gridsOf } from "../helpers/power-grid";
import { markDirtyStructure } from "../helpers/state-utils";
import type {
  CatalogueData,
  DomainEvent,
  H3Index,
  WorldState,
} from "../types/index";

type Buses = ReadonlyMap<H3Index, readonly H3Index[]>;

export interface PowerTickOutput {
  readonly hexPools: Record<H3Index, HexChannelAccumulator>;
  readonly emissions: EmissionRecord[];
}

export function runPowerAndStructureSystem(
  state: WorldState,
  dtHours: number,
  catalogue: CatalogueData,
  registry: ChannelRegistry,
  events: DomainEvent[],
): PowerTickOutput {
  const hexPools: Record<H3Index, HexChannelAccumulator> = {};
  const buses = openBuses(state, catalogue, hexPools);
  const emissions: EmissionRecord[] = [];
  const operational = Object.values(state.structures).filter(
    (s) => s.status === "OPERATIONAL",
  );

  // Pass 1: Power producers & storage registration first so consumers see accurate hex bus.
  runChannelPass(state, operational, dtHours, catalogue, registry, hexPools, events, true);
  // Pass 2: All remaining channels (Emission, Remediation, Biomass, Water, Shelter, Relay, Sensor).
  runChannelPass(state, operational, dtHours, catalogue, registry, hexPools, events, false);

  for (const [h3, pool] of Object.entries(hexPools)) {
    const cells = buses.get(h3) ?? [h3];
    if (cells[0] !== h3) continue;
    const spilledKwh = settleHexPowerBus(state, cells, pool, dtHours, buses, catalogue);
    for (const on of cells) {
      const cell = state.cells[on];
      if (!cell) continue;
      cell.busTakesKw = Number(pool.demandKw.toFixed(2));
      cell.busSpillsKw = Number((spilledKwh / dtHours).toFixed(2));
    }
    emissions.push(...pool.emissions);
  }
  return { hexPools, emissions };
}

/** All cells of a grid keep one account between them; returns those cells, by each of them. */
function openBuses(state: WorldState, catalogue: CatalogueData, hexPools: Record<H3Index, HexChannelAccumulator>): Buses {
  const buses = new Map<H3Index, readonly H3Index[]>();
  for (const { fedBy } of gridsOf(state, catalogue)) {
    const cells = [...fedBy.keys()];
    const pool = createHexAccumulator();
    for (const h3 of cells) {
      buses.set(h3, cells);
      hexPools[h3] = pool;
    }
  }
  return buses;
}

function runChannelPass(
  state: WorldState,
  structures: readonly WorldState["structures"][string][],
  dtHours: number,
  catalogue: CatalogueData,
  registry: ChannelRegistry,
  hexPools: Record<H3Index, HexChannelAccumulator>,
  events: DomainEvent[],
  supplyPass: boolean,
): void {
  for (const structure of structures) {
    const cell = state.cells[structure.h3Index];
    const design = catalogue.designs[structure.template];
    if (!cell || !design) {
      continue;
    }
    const pool = hexPools[cell.h3Index] ?? createHexAccumulator();
    hexPools[cell.h3Index] = pool;
    for (const channel of design.channels) {
      const isSupply =
        channel.type === "PowerProducer" || channel.type === "PowerStorage";
      if (isSupply !== supplyPass) {
        continue;
      }
      registry.dispatch(channel, {
        state,
        structure,
        cell,
        catalogue,
        dtHours,
        hexPool: pool,
        events,
      });
    }
  }
}

/** Returns the charge nothing could take. */
function settleHexPowerBus(
  state: WorldState,
  cells: readonly H3Index[],
  pool: HexChannelAccumulator,
  dtHours: number,
  buses: Buses,
  catalogue: CatalogueData,
): number {
  const netKwh = (pool.generatedKw - pool.demandKw) * dtHours;
  if (netKwh >= 0) {
    let surplus = fillBanks(state, pool, netKwh, dtHours);
    // Half to the capacitors of the towers while the bus fills, so neither they nor the chassis on it wait for the other.
    surplus -= surplus / 2 - fillReserves(state, pool.reserves, surplus / 2);
    surplus = fillReserves(state, pool.reserves, fillBus(state, cells, surplus));
    surplus = fillTanks(state, cells, surplus, dtHours, catalogue);
    return pool.hasTier2Producer ? shareWithNeighbors(state, cells, surplus, buses) : surplus;
  }
  let deficit = -netKwh;
  for (const entry of pool.storageStructures) {
    const take = Math.min(entry.structure.storedKwh, entry.spec.dischargeKw * dtHours, deficit);
    if (take > 0) {
      entry.structure.storedKwh -= take;
      deficit -= take;
      markDirtyStructure(state, entry.structure.structureId);
    }
  }
  return 0;
}

/** Returns what the banks could not take. */
function fillBanks(state: WorldState, pool: HexChannelAccumulator, kwh: number, dtHours: number): number {
  let surplus = kwh;
  for (const { spec, structure } of pool.storageStructures) {
    const cap = Math.min(Math.max(0, spec.capacityKwh - structure.storedKwh), spec.chargeKw * dtHours, surplus);
    if (cap <= 0) continue;
    structure.storedKwh += cap;
    surplus -= cap;
    markDirtyStructure(state, structure.structureId);
  }
  return surplus;
}

/** A MK-II producer passes on what its own bus cannot hold: energy is never counted twice. Returns what the others had no room for either. */
function shareWithNeighbors(state: WorldState, cells: readonly H3Index[], leftover: number, buses: Buses): number {
  const around = new Set(cells.flatMap((h3) => state.cells[h3]?.neighbors ?? []));
  const nbs = [...around].filter((h3) => !cells.includes(h3) && state.cells[h3]?.isWater === false);
  if (leftover <= 0 || nbs.length === 0) return leftover;
  return nbs.reduce((left, h3) => left + fillBus(state, buses.get(h3) ?? [h3], leftover / nbs.length), 0);
}
