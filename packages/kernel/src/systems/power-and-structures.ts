import type {
  ChannelRegistry,
  EmissionRecord,
  HexChannelAccumulator,
} from "../channels/index";
import { createHexAccumulator } from "../channels/index";
import {
  clamp,
  markDirtyCell,
  markDirtyStructure,
} from "../helpers/state-utils";
import type {
  CatalogueData,
  DomainEvent,
  H3Index,
  WorldState,
} from "../types/index";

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
  const emissions: EmissionRecord[] = [];
  const operational = Object.values(state.structures).filter(
    (s) => s.status === "OPERATIONAL",
  );

  // Pass 1: Power producers & storage registration first so consumers see accurate hex bus.
  runChannelPass(state, operational, dtHours, catalogue, registry, hexPools, events, true);
  // Pass 2: All remaining channels (Emission, Remediation, Biomass, Water, Shelter, Relay, Sensor).
  runChannelPass(state, operational, dtHours, catalogue, registry, hexPools, events, false);

  for (const [h3, pool] of Object.entries(hexPools)) {
    settleHexPowerBus(state, h3, pool, dtHours);
    emissions.push(...pool.emissions);
  }
  return { hexPools, emissions };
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

function settleHexPowerBus(
  state: WorldState,
  h3: H3Index,
  pool: HexChannelAccumulator,
  dtHours: number,
): void {
  const netKwh = (pool.generatedKw - pool.demandKw) * dtHours;
  const cell = state.cells[h3];
  if (netKwh >= 0) {
    let surplus = netKwh;
    for (const entry of pool.storageStructures) {
      const room = Math.max(0, entry.spec.capacityKwh - entry.structure.storedKwh);
      const cap = Math.min(room, entry.spec.chargeKw * dtHours, surplus);
      if (cap > 0) {
        entry.structure.storedKwh += cap;
        surplus -= cap;
        markDirtyStructure(state, entry.structure.structureId);
      }
    }
    if (cell && surplus > 0) {
      distributeSurplusPower(state, cell, surplus, Boolean(pool.hasTier2Producer));
    }
    return;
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
}

function distributeSurplusPower(
  state: WorldState,
  cell: NonNullable<WorldState["cells"][string]>,
  surplus: number,
  shareToNeighbors: boolean,
): void {
  const localRoom = Math.max(0, 12 - cell.busBufferKwh);
  const localTake = Math.min(localRoom, surplus);
  if (localTake > 0) {
    cell.busBufferKwh = clamp(cell.busBufferKwh + localTake, 0, 12);
    markDirtyCell(state, cell.h3Index);
  }
  const leftover = surplus - localTake;
  const targetSurplus = shareToNeighbors ? Math.max(leftover, surplus * 0.5) : 0;
  if (!shareToNeighbors || targetSurplus <= 0) {
    return;
  }
  const nbs = cell.neighbors
    .map((id) => state.cells[id])
    .filter((c): c is NonNullable<typeof c> => c !== undefined && !c.isWater);
  if (nbs.length === 0) {
    return;
  }
  const perNb = Math.min(targetSurplus, surplus) / nbs.length;
  for (const nb of nbs) {
    const next = clamp(nb.busBufferKwh + perNb, 0, 12);
    if (next > nb.busBufferKwh) {
      nb.busBufferKwh = next;
      markDirtyCell(state, nb.h3Index);
    }
  }
}
